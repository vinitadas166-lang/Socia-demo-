'use client';

import React, { FC } from 'react';
import clsx from 'clsx';

export const VideoOrImage: FC<{
  src: string;
  autoplay?: boolean;
  isContain?: boolean;
  className?: string;
  imageClassName?: string;
  videoClassName?: string;
}> = ({
  src,
  autoplay = false,
  isContain = false,
  className,
  imageClassName,
  videoClassName,
}) => {
  if (!src) return null;
  const isVideo = /\.(mp4|mov|webm|ogg|m4v)(\?|$)/i.test(src);

  if (isVideo) {
    return (
      <video
        src={src}
        autoPlay={autoplay}
        muted={autoplay}
        loop={autoplay}
        controls
        playsInline
        className={clsx(
          'w-full h-full',
          isContain ? 'object-contain' : 'object-cover',
          className,
          videoClassName
        )}
      />
    );
  }

  return (
    <img
      src={src}
      alt=""
      className={clsx(
        'w-full h-full',
        isContain ? 'object-contain' : 'object-cover',
        className,
        imageClassName
      )}
    />
  );
};
