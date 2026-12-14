import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { formatPhoneMask, stripSpaces } from '../api';
import { useTr } from '../i18n';

interface NoSpaceInputProps {
  id?: string;
  label?: string;
  value: string;
  onChange: (val: string) => void;
  type?: 'text' | 'password' | 'tel' | 'email';
  placeholder?: string;
  disabled?: boolean;
  autoComplete?: string;
  className?: string;
  helperText?: string;
  icon?: React.ReactNode;
}

export function NoSpaceInput({
  id,
  label,
  value,
  onChange,
  type = 'text',
  placeholder,
  disabled = false,
  autoComplete,
  className = '',
  helperText,
  icon,
}: NoSpaceInputProps) {
  const tr = useTr();
  const [showPwd, setShowPwd] = useState(false);
  const inputType = type === 'password' && showPwd ? 'text' : type;

  return (
    <div className={`space-y-1.5 ${className}`}>
      {label && (
        <label
          htmlFor={id}
          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
        >
          {label}
        </label>
      )}
      <div className="relative">
        {icon && (
          <div className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-slate-400">
            {icon}
          </div>
        )}
        <input
          id={id}
          type={inputType}
          inputMode={type === 'tel' ? 'numeric' : undefined}
          maxLength={type === 'tel' ? 12 : undefined}
          value={value}
          disabled={disabled}
          autoComplete={autoComplete}
          placeholder={placeholder}
          onKeyDown={(e) => {
            if (e.key === ' ') {
              e.preventDefault();
            }
          }}
          onChange={(e) => {
            if (type === 'tel') {
              onChange(formatPhoneMask(e.target.value, value));
            } else {
              onChange(stripSpaces(e.target.value));
            }
          }}
          onPaste={(e) => {
            e.preventDefault();
            const pasted = e.clipboardData.getData('text');
            if (type === 'tel') {
              onChange(formatPhoneMask(pasted));
              return;
            }
            const clean = stripSpaces(pasted);
            const target = e.currentTarget;
            const start = target.selectionStart ?? value.length;
            const end = target.selectionEnd ?? value.length;
            const next = value.slice(0, start) + clean + value.slice(end);
            onChange(stripSpaces(next));
          }}
          className={`w-full rounded-xl border text-base sm:text-sm transition-all duration-150 outline-none ${
            icon ? 'pl-10' : 'pl-3.5'
          } ${type === 'password' ? 'pr-10' : 'pr-3.5'} py-2.5 ${
            disabled
              ? 'cursor-not-allowed border-slate-200 bg-slate-200/80 text-slate-400 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-500'
              : 'border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:ring-blue-500/25'
          } ${type === 'tel' ? 'font-mono-num' : ''}`}
        />
        {type === 'password' && !disabled && (
          <button
            type="button"
            tabIndex={-1}
            onClick={() => setShowPwd((v) => !v)}
            aria-label={showPwd ? tr('Şifrəni gizlət') : tr('Şifrəni göstər')}
            className="absolute inset-y-0 right-2.5 flex items-center rounded-lg px-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        )}
      </div>
      {helperText && (
        <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
          {helperText}
        </p>
      )}
    </div>
  );
}
