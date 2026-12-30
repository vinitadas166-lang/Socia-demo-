import { Metadata } from 'next';
import Link from 'next/link';
import { getT } from '@gitroom/react/translation/get.translation.service.backend';
import { LogoTextComponent } from '@gitroom/frontend/components/ui/logo-text.component';

export const metadata: Metadata = {
  title: 'SOCIA — Error',
  description: 'We ran into a temporary issue loading this page on SOCIA.',
};

export default async function Page() {
  const t = await getT();
  return (
    <div className="flex-1 flex items-center justify-center p-[24px]">
      <div className="max-w-[440px] w-full bg-newBgColorInner border border-newTableBorder rounded-[14px] p-[32px] text-center flex flex-col items-center gap-[16px]">
        <LogoTextComponent />
        <h1 className="text-[20px] font-[700] text-textColor">
          {t('something_went_wrong', 'Something went wrong')}
        </h1>
        <p className="text-[14px] text-textItemBlur">
          {t(
            'we_are_experiencing_some_difficulty_try_to_refresh_the_page',
            'We are experiencing some difficulty, try to refresh the page'
          )}
        </p>
        <Link
          href="/launches"
          className="px-[18px] py-[10px] rounded-[8px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[14px] font-[600] transition-colors"
        >
          {t('back_to_dashboard', 'Back to SOCIA')}
        </Link>
      </div>
    </div>
  );
}
