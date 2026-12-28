import React from 'react';

interface BrandLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_MAP = {
  xs: 'w-8 h-8 rounded-lg',
  sm: 'w-9 h-9 rounded-xl',
  md: 'w-10 h-10 rounded-xl',
  lg: 'w-12 h-12 rounded-2xl',
};

/** Renders the official EduPulse AI app mark inside a crisp frame. */
export const BrandLogo: React.FC<BrandLogoProps> = ({ size = 'md', className = '' }) => (
  <img
    src="/icons/edupulse-logo-192.png"
    alt="EduPulse AI"
    className={`${SIZE_MAP[size]} object-cover shrink-0 shadow-sm ring-1 ring-[#F4EDE0]/25 select-none ${className}`}
  />
);
