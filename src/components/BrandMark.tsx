import React, { useState } from 'react';

interface BrandMarkProps {
  name: string;
  logoUrl?: string;
  primaryColor?: string;
  size?: 'sm' | 'md' | 'lg';
  showTagline?: string;
}

function isSafeLogoUrl(url?: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function BrandMark({
  name,
  logoUrl,
  primaryColor = '#10b981',
  size = 'md',
  showTagline,
}: BrandMarkProps) {
  const [imgError, setImgError] = useState(false);
  const iconSize = size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-11 h-11' : 'w-8 h-8';
  const textClass =
    size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';
  const showCustomImg = isSafeLogoUrl(logoUrl) && !imgError;

  return (
    <div className="flex items-center gap-2.5 min-w-0">
      {showCustomImg ? (
        <img
          src={logoUrl}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className={`${iconSize} rounded-lg object-contain shrink-0`}
        />
      ) : (
        <svg
          viewBox="0 0 36 36"
          className={`${iconSize} shrink-0`}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="pearLogoGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#f1f5f9" />
              <stop offset="55%" stopColor={primaryColor} />
              <stop offset="100%" stopColor="#064e3b" />
            </linearGradient>
          </defs>
          <rect
            x="1.5"
            y="1.5"
            width="33"
            height="33"
            rx="10"
            fill="#070c0a"
            stroke="rgba(203,213,225,0.2)"
            strokeWidth="1"
          />
          {/* Minimalist geometric pear silhouette */}
          <path
            d="M18 9.2c-1.8 0-3.1 1.6-3.4 3.8-.3 2.1-1.3 3.4-2.5 5-1.5 2-2.2 3.9-2.2 5.6 0 4.1 3.6 6.8 8.1 6.8s8.1-2.7 8.1-6.8c0-1.7-.7-3.6-2.2-5.6-1.2-1.6-2.2-2.9-2.5-5-.3-2.2-1.6-3.8-3.4-3.8z"
            fill="none"
            stroke="url(#pearLogoGrad)"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M18.6 9.1c.6-1.8 1.9-3 3.6-3.2"
            fill="none"
            stroke="#e2e8f0"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      )}
      <div className="min-w-0 leading-tight">
        <span
          className={`font-display font-semibold tracking-tight text-white whitespace-nowrap truncate block ${textClass}`}
        >
          {name || 'PEAR AI'}
        </span>
        {showTagline ? (
          <span className="text-[11px] tracking-[0.14em] text-[#98a8a2] block truncate">
            {showTagline}
          </span>
        ) : null}
      </div>
    </div>
  );
}
