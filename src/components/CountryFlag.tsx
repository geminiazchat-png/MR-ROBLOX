import React from 'react';
import type { PhoneCountryCode } from '../types';

export function CountryFlag({
  code,
  className = 'h-3.5 w-5 shrink-0 rounded-[3px] shadow-xs ring-1 ring-black/10 dark:ring-white/15',
}: {
  code: PhoneCountryCode;
  className?: string;
}) {
  switch (code) {
    case 'AZ':
      return (
        <svg viewBox="0 0 21 15" className={className} aria-hidden="true">
          <rect width="21" height="5" y="0" fill="#00B5E2" />
          <rect width="21" height="5" y="5" fill="#EF3340" />
          <rect width="21" height="5" y="10" fill="#509E2F" />
          <circle cx="10.2" cy="7.5" r="1.9" fill="#FFFFFF" />
          <circle cx="10.8" cy="7.5" r="1.5" fill="#EF3340" />
          <polygon points="12.2,6.4 12.5,7.2 13.3,7.5 12.5,7.8 12.2,8.6 11.9,7.8 11.1,7.5 11.9,7.2" fill="#FFFFFF" />
        </svg>
      );
    case 'TR':
      return (
        <svg viewBox="0 0 21 15" className={className} aria-hidden="true">
          <rect width="21" height="15" fill="#E30A17" />
          <circle cx="8.4" cy="7.5" r="3.4" fill="#FFFFFF" />
          <circle cx="9.4" cy="7.5" r="2.7" fill="#E30A17" />
          <polygon points="12.6,6.1 13.1,7.1 14.2,7.5 13.1,7.9 12.6,8.9 12.1,7.9 11.1,7.5 12.1,7.1" fill="#FFFFFF" />
        </svg>
      );
    case 'US':
      return (
        <svg viewBox="0 0 21 15" className={className} aria-hidden="true">
          <rect width="21" height="15" fill="#FFFFFF" />
          <rect width="21" height="2.2" y="0" fill="#B22234" />
          <rect width="21" height="2.2" y="4.3" fill="#B22234" />
          <rect width="21" height="2.2" y="8.6" fill="#B22234" />
          <rect width="21" height="2.2" y="12.8" fill="#B22234" />
          <rect width="9.5" height="8.2" fill="#3C3B6E" />
          <circle cx="2.4" cy="2.1" r="0.6" fill="#FFFFFF" />
          <circle cx="4.8" cy="2.1" r="0.6" fill="#FFFFFF" />
          <circle cx="7.2" cy="2.1" r="0.6" fill="#FFFFFF" />
          <circle cx="3.6" cy="4.1" r="0.6" fill="#FFFFFF" />
          <circle cx="6.0" cy="4.1" r="0.6" fill="#FFFFFF" />
          <circle cx="2.4" cy="6.1" r="0.6" fill="#FFFFFF" />
          <circle cx="4.8" cy="6.1" r="0.6" fill="#FFFFFF" />
          <circle cx="7.2" cy="6.1" r="0.6" fill="#FFFFFF" />
        </svg>
      );
    case 'GB':
      return (
        <svg viewBox="0 0 21 15" className={className} aria-hidden="true">
          <rect width="21" height="15" fill="#012169" />
          <path d="M0,0 L21,15 M21,0 L0,15" stroke="#FFFFFF" strokeWidth="2.8" />
          <path d="M0,0 L21,15 M21,0 L0,15" stroke="#C8102E" strokeWidth="1.3" />
          <rect x="8.5" y="0" width="4" height="15" fill="#FFFFFF" />
          <rect x="0" y="5.5" width="21" height="4" fill="#FFFFFF" />
          <rect x="9.3" y="0" width="2.4" height="15" fill="#C8102E" />
          <rect x="0" y="6.3" width="21" height="2.4" fill="#C8102E" />
        </svg>
      );
    case 'DE':
      return (
        <svg viewBox="0 0 21 15" className={className} aria-hidden="true">
          <rect width="21" height="5" y="0" fill="#111827" />
          <rect width="21" height="5" y="5" fill="#DD0000" />
          <rect width="21" height="5" y="10" fill="#FFCE00" />
        </svg>
      );
    case 'RU':
      return (
        <svg viewBox="0 0 21 15" className={className} aria-hidden="true">
          <rect width="21" height="5" y="0" fill="#FFFFFF" />
          <rect width="21" height="5" y="5" fill="#0039A6" />
          <rect width="21" height="5" y="10" fill="#D52B1E" />
        </svg>
      );
    case 'FR':
      return (
        <svg viewBox="0 0 21 15" className={className} aria-hidden="true">
          <rect width="7" height="15" x="0" fill="#0055A4" />
          <rect width="7" height="15" x="7" fill="#FFFFFF" />
          <rect width="7" height="15" x="14" fill="#EF4135" />
        </svg>
      );
    case 'CN':
      return (
        <svg viewBox="0 0 21 15" className={className} aria-hidden="true">
          <rect width="21" height="15" fill="#DE2910" />
          <polygon points="4.5,2.4 5.2,4.4 7.3,4.4 5.6,5.6 6.2,7.6 4.5,6.4 2.8,7.6 3.4,5.6 1.7,4.4 3.8,4.4" fill="#FFDE00" />
          <circle cx="8.7" cy="2.6" r="0.6" fill="#FFDE00" />
          <circle cx="9.8" cy="4.2" r="0.6" fill="#FFDE00" />
          <circle cx="9.6" cy="6.1" r="0.6" fill="#FFDE00" />
          <circle cx="8.3" cy="7.5" r="0.6" fill="#FFDE00" />
        </svg>
      );
    case 'JP':
      return (
        <svg viewBox="0 0 21 15" className={className} aria-hidden="true">
          <rect width="21" height="15" fill="#FFFFFF" />
          <circle cx="10.5" cy="7.5" r="4.2" fill="#BC002D" />
        </svg>
      );
    case 'AE':
      return (
        <svg viewBox="0 0 21 15" className={className} aria-hidden="true">
          <rect width="15.5" height="5" x="5.5" y="0" fill="#00732F" />
          <rect width="15.5" height="5" x="5.5" y="5" fill="#FFFFFF" />
          <rect width="15.5" height="5" x="5.5" y="10" fill="#111827" />
          <rect width="5.5" height="15" x="0" y="0" fill="#FF0000" />
        </svg>
      );
  }
}
