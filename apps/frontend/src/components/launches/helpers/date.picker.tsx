import { FC, useCallback, useEffect, useState } from 'react';
import dayjs from 'dayjs';
import clsx from 'clsx';
import { Calendar, TimeInput } from '@mantine/dates';
import { useClickOutside } from '@mantine/hooks';
import { Button } from '@gitroom/react/form/button';
import { isUSCitizen } from './isuscitizen.utils';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import {
  newDayjs,
  toPickerDate,
} from '@gitroom/frontend/components/layout/set.timezone';
import {
  CalendarIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DropdownArrowIcon,
} from '@gitroom/frontend/components/ui/icons';

// one part of the time in the mobile sheet, typed or stepped with the arrows
const TimeField: FC<{
  value: number;
  min: number;
  max: number;
  pad?: boolean;
  onChange: (value: number) => void;
}> = ({ value, min, max, pad, onChange }) => {
  const [text, setText] = useState<string | null>(null);
  const format = (num: number) =>
    pad ? String(num).padStart(2, '0') : String(num);
  const step = (delta: number) => () => {
    const range = max - min + 1;
    onChange(((value - min + delta + range) % range) + min);
  };

  return (
    <div className="w-[74px] min-w-[56px] flex flex-col items-center gap-[4px] text-textItemBlur">
      <button
        type="button"
        onClick={step(1)}
        aria-label="Increase"
        className="min-w-[44px] min-h-[36px] flex items-center justify-center rounded-[6px] cursor-pointer hover:bg-boxHover active:scale-95 transition-all touch-manipulation"
      >
        <DropdownArrowIcon rotated={true} />
      </button>
      <input
        value={text ?? format(value)}
        placeholder={format(value)}
        inputMode="numeric"
        maxLength={2}
        onFocus={() => setText('')}
        onChange={(e) => setText(e.target.value.replace(/\D/g, ''))}
        onBlur={() => {
          const num = parseInt(text || '', 10);
          if (!isNaN(num)) {
            onChange(Math.min(max, Math.max(min, num)));
          }
          setText(null);
        }}
        className="w-full h-[52px] rounded-[10px] border border-newColColor focus:border-btnPrimary bg-newBgColorInner text-center text-[14px] text-textColor outline-none"
      />
      <button
        type="button"
        onClick={step(-1)}
        aria-label="Decrease"
        className="min-w-[44px] min-h-[36px] flex items-center justify-center rounded-[6px] cursor-pointer hover:bg-boxHover active:scale-95 transition-all touch-manipulation"
      >
        <DropdownArrowIcon />
      </button>
    </div>
  );
};

// the calendar and the time, in the desktop popover or in the mobile sheet
export const DatePickerPanel: FC<{
  date: dayjs.Dayjs;
  onChange: (day: dayjs.Dayjs) => void;
  sheet?: boolean;
}> = (props) => {
  const { date, onChange, sheet } = props;
  const t = useT();
  const [month, setMonth] = useState(toPickerDate(date));

  // the pickers give machine-local dates, so their wall clock is read with
  // plain dayjs and then placed in the user's timezone
  const changeDate = useCallback(
    (type: 'date' | 'time') => (day: Date) => {
      onChange(
        newDayjs(
          type === 'time'
            ? date.format('YYYY-MM-DD') + ' ' + dayjs(day).format('HH:mm:ss')
            : dayjs(day).format('YYYY-MM-DD') + ' ' + date.format('HH:mm:ss')
        )
      );
    },
    [date]
  );

  const changeTime = useCallback(
    (hour: number, minute: number) => {
      onChange(
        newDayjs(
          date.format('YYYY-MM-DD') +
            ' ' +
            [hour, minute, 0].map((p) => String(p).padStart(2, '0')).join(':')
        )
      );
    },
    [date]
  );

  if (sheet) {
    const twelveHours = isUSCitizen();
    const pm = date.hour() >= 12;
    return (
      <div className="flex flex-col">
        <div className="flex items-center gap-[16px] mb-[12px]">
          <div className="w-[55px] text-[15px] font-[600]">
            {t('date', 'Date')}
          </div>
          <div className="flex-1 h-[52px] px-[16px] flex items-center rounded-[10px] border border-newColColor bg-newBgColorInner text-[14px]">
            {date.format('ddd, D MMMM')}
          </div>
        </div>
        <div className="bg-newSettings rounded-[12px] px-[16px] py-[12px] mb-[24px]">
          <div className="flex items-center gap-[8px] mb-[12px]">
            <div className="flex-1 text-[15px] font-[600]">
              {dayjs(month).format('MMMM, YYYY')}
            </div>
            <button
              type="button"
              aria-label={t('previous_month', 'Previous month')}
              onClick={() =>
                setMonth(dayjs(month).subtract(1, 'month').toDate())
              }
              className="w-[44px] h-[44px] flex justify-center items-center cursor-pointer text-textItemBlur rounded-[8px] hover:bg-boxHover active:scale-95 transition-all touch-manipulation"
            >
              <ChevronLeftIcon
                size={20}
                strokeWidth={1.8}
                className="rtl:rotate-180"
              />
            </button>
            <button
              type="button"
              aria-label={t('next_month', 'Next month')}
              onClick={() => setMonth(dayjs(month).add(1, 'month').toDate())}
              className="w-[44px] h-[44px] flex justify-center items-center cursor-pointer text-textItemBlur rounded-[8px] hover:bg-boxHover active:scale-95 transition-all touch-manipulation"
            >
              <ChevronRightIcon
                size={20}
                strokeWidth={1.8}
                className="rtl:rotate-180"
              />
            </button>
          </div>
          <Calendar
            date={month}
            onDateChange={(d) => setMonth(new Date(d))}
            getDayProps={(day) => {
              const dayDate = new Date(day);
              const isSelected = dayjs(dayDate).isSame(toPickerDate(date), 'day');
              const isToday = dayjs(dayDate).isSame(toPickerDate(newDayjs()), 'day');
              return {
                selected: isSelected,
                onClick: () => {
                  setMonth(dayDate);
                  changeDate('date')(dayDate);
                },
                className: clsx(
                  '!w-full !max-w-[40px] !h-[40px] !leading-[40px] !rounded-[8px] !text-[14px]',
                  isSelected
                    ? '!bg-boxFocused !text-textItemFocused !font-[600] !outline-none'
                    : isToday
                    ? '!text-[#38bdf8] !font-[600]'
                    : '!text-textItemBlur !font-[400]'
                ),
              };
            }}
            classNames={{
              calendarHeader: '!hidden',
              day: 'hover:bg-boxHover',
              weekday: '!text-[15px] !font-[600] !text-textItemBlur',
            }}
          />
        </div>
        <div className="flex items-center gap-[16px]">
          <div className="w-[55px] text-[15px] font-[600]">
            {t('time', 'Time')}
          </div>
          <div className="flex items-center gap-[12px] min-w-0">
            <div className="flex rtl:flex-row-reverse items-center gap-[4px] min-w-0">
              {twelveHours ? (
                <TimeField
                  value={date.hour() % 12 || 12}
                  min={1}
                  max={12}
                  onChange={(hour) =>
                    changeTime((hour % 12) + (pm ? 12 : 0), date.minute())
                  }
                />
              ) : (
                <TimeField
                  value={date.hour()}
                  min={0}
                  max={23}
                  pad={true}
                  onChange={(hour) => changeTime(hour, date.minute())}
                />
              )}
              <div className="text-[14px] font-[600]">:</div>
              <TimeField
                value={date.minute()}
                min={0}
                max={59}
                pad={true}
                onChange={(minute) => changeTime(date.hour(), minute)}
              />
            </div>
            {twelveHours && (
              <div className="h-[52px] flex gap-[3px] p-[4px] rounded-[8px] border border-newColColor bg-newBgColorInner">
                {[false, true].map((isPm) => (
                  <button
                    type="button"
                    key={String(isPm)}
                    aria-pressed={isPm === pm}
                    onClick={() =>
                      changeTime(
                        (date.hour() % 12) + (isPm ? 12 : 0),
                        date.minute()
                      )
                    }
                    className={clsx(
                      'w-[44px] h-[44px] flex justify-center items-center rounded-[6px] text-[14px] cursor-pointer select-none active:scale-95 transition-all touch-manipulation',
                      isPm === pm
                        ? 'bg-boxFocused text-textItemFocused'
                        : 'text-textItemBlur hover:bg-boxHover'
                    )}
                  >
                    {isPm ? 'pm' : 'am'}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <Calendar
        getDayProps={(day) => {
          const dayDate = new Date(day);
          const isSelected = dayjs(dayDate).isSame(toPickerDate(date), 'day');
          return {
            selected: isSelected,
            onClick: () => changeDate('date')(dayDate),
            className: isSelected
              ? '!text-white !bg-seventh !outline-none'
              : '!text-textColor',
          };
        }}
        classNames={{
          day: 'hover:bg-seventh',
          calendarHeaderControl: 'text-textColor hover:bg-third',
          calendarHeaderLevel: 'text-textColor hover:bg-third',
        }}
      />
      <TimeInput
        onChange={(e) => {
          const [h, m] = (e.currentTarget.value || '00:00').split(':').map(Number);
          if (!Number.isNaN(h) && !Number.isNaN(m)) {
            changeTime(h, m);
          }
        }}
        label="Pick time"
        classNames={{
          label: 'text-textColor py-[12px]',
          input:
            'bg-sixth h-[40px] border border-tableBorder text-textColor rounded-[4px] outline-none',
        }}
        defaultValue={date.format('HH:mm')}
      />
    </>
  );
};

export const DatePicker: FC<{
  date: dayjs.Dayjs;
  onChange: (day: dayjs.Dayjs) => void;
  // opens a picker somewhere else instead of the popover
  onOpen?: () => void;
}> = (props) => {
  const { date, onChange, onOpen } = props;
  const [open, setOpen] = useState(false);
  const t = useT();

  const changeShow = useCallback(() => {
    setOpen((prev) => !prev);
  }, []);
  const ref = useClickOutside<HTMLDivElement>(() => {
    setOpen(false);
  });
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  return (
    <div
      className="relative flex-1 mobile:min-w-0 ml-[7px] mobile:ml-0"
      ref={ref}
    >
      <button
        type="button"
        onClick={onOpen || changeShow}
        aria-expanded={open}
        className="w-full px-[16px] mobile:px-[10px] border border-newTextColor/10 mobile:border-newTextColor/[0.08] rounded-[8px] justify-center flex gap-[8px] items-center h-[44px] mobile:h-[40px] text-[15px] mobile:text-[13px] whitespace-nowrap font-[600] select-none cursor-pointer hover:bg-boxHover active:scale-[0.98] transition-all touch-manipulation"
      >
        <span className="shrink-0">
          <CalendarIcon />
        </span>
        <span className="mobile:hidden">
          {date.format(isUSCitizen() ? 'MM/DD/YYYY hh:mm A' : 'DD/MM/YYYY HH:mm')}
        </span>
        <span className="hidden mobile:block truncate">
          {date.format(isUSCitizen() ? 'MMM D, h:mm A' : 'D MMM, HH:mm')}
        </span>
      </button>
      {open && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="animate-fadeIn absolute bottom-[100%] mb-[16px] start-[50%] -translate-x-[50%] bg-sixth border border-tableBorder text-textColor rounded-[16px] z-[300] p-[16px] flex flex-col"
        >
          <DatePickerPanel date={date} onChange={onChange} />
          <Button type="button" className="mt-[12px]" onClick={changeShow}>
            {t('close', 'Close')}
          </Button>
        </div>
      )}
    </div>
  );
};
