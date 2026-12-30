'use client';

import React, { ImgHTMLAttributes } from 'react';

export interface SafeImageProps extends ImgHTMLAttributes<HTMLImageElement> {
  fill?: boolean;
  priority?: boolean;
  unoptimized?: boolean;
  quality?: number;
}

const SafeImage: React.FC<SafeImageProps> = ({
  src,
  alt = '',
  fill,
  priority: _priority,
  unoptimized: _unoptimized,
  quality: _quality,
  style,
  ...props
}) => {
  const resolvedStyle = fill
    ? { position: 'absolute' as const, inset: 0, width: '100%', height: '100%', ...style }
    : style;

  return <img src={src || '/no-picture.jpg'} alt={alt} style={resolvedStyle} {...props} />;
};

export default SafeImage;
