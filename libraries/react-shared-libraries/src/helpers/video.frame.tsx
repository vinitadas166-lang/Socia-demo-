'use client';

import React, { FC } from 'react';
import clsx from 'clsx';

export const VideoFrame: FC<{
  url: string;
  className?: string;
  autoplay?: boolean;
}> = ({ url, className, autoplay = false }) => {
  if (!url) return null;
  const isVideo = /\.(mp4|mov|webm|ogg|m4v)(\?|$)/i.test(url);
  if (isVideo) {
    return (
      <video
        src={url}
        autoPlay={autoplay}
        muted
        playsInline
        preload="metadata"
        className={clsx('w-full h-full object-cover', className)}
      />
    );
  }
  return (
    <img
      src={url}
      alt=""
      className={clsx('w-full h-full object-cover', className)}
    />
  );
};
