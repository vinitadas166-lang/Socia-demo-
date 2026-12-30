'use client';

import React, { FC, useMemo, useState } from 'react';
import clsx from 'clsx';

export enum Theme {
  DARK = 'dark',
  LIGHT = 'light',
  AUTO = 'auto',
}

interface EmojiEntry {
  emoji: string;
  keywords: string;
}

const EMOJI_CATEGORIES: { id: string; label: string; items: EmojiEntry[] }[] = [
  {
    id: 'popular',
    label: 'Popular',
    items: [
      { emoji: '😀', keywords: 'grin smile happy' },
      { emoji: '😁', keywords: 'beam grin happy' },
      { emoji: '😂', keywords: 'laugh joy lol' },
      { emoji: '🤣', keywords: 'rofl laugh' },
      { emoji: '😊', keywords: 'blush smile' },
      { emoji: '😍', keywords: 'love heart eyes' },
      { emoji: '🤩', keywords: 'star excited' },
      { emoji: '😎', keywords: 'cool sunglasses' },
      { emoji: '🥳', keywords: 'party celebrate' },
      { emoji: '🤔', keywords: 'think hmm' },
      { emoji: '🙌', keywords: 'hands celebrate praise' },
      { emoji: '👏', keywords: 'clap applause' },
      { emoji: '🔥', keywords: 'fire hot lit trending' },
      { emoji: '✨', keywords: 'sparkles magic new' },
      { emoji: '🚀', keywords: 'rocket launch growth' },
      { emoji: '💡', keywords: 'idea bulb tip' },
      { emoji: '🎯', keywords: 'target goal bullseye' },
      { emoji: '✅', keywords: 'check done yes' },
      { emoji: '❤️', keywords: 'heart love red' },
      { emoji: '💯', keywords: '100 perfect' },
      { emoji: '🎉', keywords: 'tada confetti party' },
      { emoji: '📈', keywords: 'chart growth stonks' },
      { emoji: '📣', keywords: 'megaphone announce' },
      { emoji: '👇', keywords: 'down point below' },
    ],
  },
  {
    id: 'faces',
    label: 'Faces',
    items: [
      { emoji: '🙂', keywords: 'smile slight' },
      { emoji: '😉', keywords: 'wink' },
      { emoji: '😌', keywords: 'relieved' },
      { emoji: '😋', keywords: 'yum delicious' },
      { emoji: '😜', keywords: 'wink tongue' },
      { emoji: '🤗', keywords: 'hug' },
      { emoji: '🤫', keywords: 'shh quiet secret' },
      { emoji: '🤭', keywords: 'oops giggle' },
      { emoji: '😏', keywords: 'smirk' },
      { emoji: '😮', keywords: 'wow surprised' },
      { emoji: '🤯', keywords: 'mind blown' },
      { emoji: '😅', keywords: 'sweat laugh' },
      { emoji: '😇', keywords: 'angel halo' },
      { emoji: '🥹', keywords: 'grateful tear' },
      { emoji: '😢', keywords: 'sad cry' },
      { emoji: '😤', keywords: 'triumph huff' },
      { emoji: '😴', keywords: 'sleep tired' },
      { emoji: '🤖', keywords: 'robot ai bot' },
    ],
  },
  {
    id: 'hands',
    label: 'Hands',
    items: [
      { emoji: '👍', keywords: 'thumbs up like yes' },
      { emoji: '👎', keywords: 'thumbs down' },
      { emoji: '👋', keywords: 'wave hello hi' },
      { emoji: '🤝', keywords: 'handshake deal partner' },
      { emoji: '🙏', keywords: 'thanks please pray' },
      { emoji: '💪', keywords: 'muscle strong flex' },
      { emoji: '✌️', keywords: 'peace victory' },
      { emoji: '🤞', keywords: 'fingers crossed luck' },
      { emoji: '👉', keywords: 'right point' },
      { emoji: '👈', keywords: 'left point' },
      { emoji: '👆', keywords: 'up point' },
      { emoji: '✍️', keywords: 'write note' },
    ],
  },
  {
    id: 'social',
    label: 'Work & Social',
    items: [
      { emoji: '📢', keywords: 'announcement news' },
      { emoji: '💬', keywords: 'chat comment message' },
      { emoji: '🧵', keywords: 'thread' },
      { emoji: '🔗', keywords: 'link url' },
      { emoji: '📌', keywords: 'pin bookmark' },
      { emoji: '📅', keywords: 'calendar schedule date' },
      { emoji: '⏰', keywords: 'alarm clock time' },
      { emoji: '💻', keywords: 'laptop code tech' },
      { emoji: '📱', keywords: 'phone mobile' },
      { emoji: '🎥', keywords: 'video camera' },
      { emoji: '📸', keywords: 'photo camera' },
      { emoji: '🎙️', keywords: 'podcast mic audio' },
      { emoji: '📝', keywords: 'memo blog post' },
      { emoji: '🏆', keywords: 'trophy award win' },
      { emoji: '💎', keywords: 'gem diamond value' },
      { emoji: '⚡', keywords: 'lightning fast zap' },
      { emoji: '🌟', keywords: 'star glow' },
      { emoji: '🌍', keywords: 'globe world earth' },
    ],
  },
  {
    id: 'hearts',
    label: 'Symbols',
    items: [
      { emoji: '🧡', keywords: 'orange heart' },
      { emoji: '💛', keywords: 'yellow heart' },
      { emoji: '💚', keywords: 'green heart' },
      { emoji: '💙', keywords: 'blue heart' },
      { emoji: '💜', keywords: 'purple heart' },
      { emoji: '🤍', keywords: 'white heart' },
      { emoji: '⭐', keywords: 'star' },
      { emoji: '❗', keywords: 'exclamation alert' },
      { emoji: '❓', keywords: 'question' },
      { emoji: '➡️', keywords: 'arrow right' },
      { emoji: '🔔', keywords: 'bell notify' },
      { emoji: '🎁', keywords: 'gift present' },
    ],
  },
];

export const LightweightEmojiPicker: FC<{
  height?: number;
  theme?: Theme | string;
  open?: boolean;
  onEmojiClick: (data: { emoji: string }) => void;
}> = ({ height = 340, theme = Theme.DARK, open = true, onEmojiClick }) => {
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('popular');

  const isLight = theme === Theme.LIGHT || theme === 'light';

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q) {
      return EMOJI_CATEGORIES.flatMap((c) => c.items).filter(
        (item) => item.keywords.includes(q) || item.emoji.includes(q)
      );
    }
    return (
      EMOJI_CATEGORIES.find((c) => c.id === activeCategory)?.items ||
      EMOJI_CATEGORIES[0].items
    );
  }, [search, activeCategory]);

  if (!open) {
    return null;
  }

  return (
    <div
      style={{ maxHeight: height }}
      className={clsx(
        'w-[296px] rounded-[10px] border shadow-xl flex flex-col overflow-hidden select-none',
        isLight
          ? 'bg-white border-gray-200 text-gray-900'
          : 'bg-[#14171f] border-[#2a2f3d] text-white'
      )}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="p-2 border-b border-current/10">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search emoji..."
          className={clsx(
            'w-full px-2.5 py-1.5 text-xs rounded-[6px] outline-none border',
            isLight
              ? 'bg-gray-50 border-gray-200 text-gray-900 placeholder:text-gray-400'
              : 'bg-[#0d1017] border-[#2a2f3d] text-white placeholder:text-gray-500'
          )}
        />
      </div>

      {!search.trim() && (
        <div className="flex gap-1 px-2 py-1.5 border-b border-current/10 overflow-x-auto text-[11px]">
          {EMOJI_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCategory(cat.id)}
              className={clsx(
                'px-2 py-1 rounded-[5px] whitespace-nowrap cursor-pointer transition-colors',
                activeCategory === cat.id
                  ? 'bg-[#2563EB] text-white font-medium'
                  : isLight
                  ? 'text-gray-600 hover:bg-gray-100'
                  : 'text-gray-400 hover:bg-white/10'
              )}
            >
              {cat.label}
            </button>
          ))}
        </div>
      )}

      <div className="p-2 grid grid-cols-6 gap-1 overflow-y-auto flex-1">
        {visibleItems.map((item, idx) => (
          <button
            key={`${item.emoji}-${idx}`}
            type="button"
            title={item.keywords}
            onClick={() => onEmojiClick({ emoji: item.emoji })}
            className={clsx(
              'h-9 w-9 rounded-[6px] flex items-center justify-center text-lg cursor-pointer transition-colors',
              isLight ? 'hover:bg-gray-100' : 'hover:bg-white/10'
            )}
          >
            {item.emoji}
          </button>
        ))}
        {visibleItems.length === 0 && (
          <div className="col-span-6 py-6 text-center text-xs opacity-60">
            No matching emojis
          </div>
        )}
      </div>
    </div>
  );
};

export default LightweightEmojiPicker;
