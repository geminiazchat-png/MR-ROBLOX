import { useEffect, useState } from 'react';
import { useTr } from '../i18n';
import { BorderId } from '../types';
import { AvatarBorderFrame } from './AvatarBorderFrame';

interface AvatarProps {
  src?: string | null;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
  borderId?: BorderId | null;
  className?: string;
  onClick?: () => void;
}

const SIZE_MAP = {
  xs: 'h-7 w-7 text-xs',
  sm: 'h-9 w-9 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-12 w-12 text-base',
  xl: 'h-20 w-20 text-2xl',
};

export function Avatar({
  src,
  name,
  size = 'md',
  online,
  borderId,
  className = '',
  onClick,
}: AvatarProps) {
  const tr = useTr();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);
  const initials = (name || '?').slice(0, 2).toUpperCase();

  const inner =
    src && !failed ? (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${SIZE_MAP[size]} rounded-xl object-cover bg-slate-200 dark:bg-slate-800`}
      />
    ) : (
      <div
        className={`${SIZE_MAP[size]} flex items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-700 font-display font-bold text-white`}
      >
        {initials}
      </div>
    );

  return (
    <div
      onClick={onClick}
      className={`relative inline-flex shrink-0 ${onClick ? 'cursor-pointer' : ''} ${className}`}
    >
      <AvatarBorderFrame borderId={borderId} size={size}>
        {inner}
      </AvatarBorderFrame>
      {typeof online === 'boolean' && (
        <span
          title={online ? tr('Onlayn') : tr('Oflayn')}
          className={`absolute -right-0.5 -bottom-0.5 z-20 h-3 w-3 rounded-full border-2 border-white dark:border-slate-900 ${
            online ? 'bg-emerald-500' : 'bg-slate-400 dark:bg-slate-600'
          }`}
        />
      )}
    </div>
  );
}
