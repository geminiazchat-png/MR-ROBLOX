import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { formatPhoneMask } from '../api';
import { useTr } from '../i18n';
import { PHONE_COUNTRIES } from '../types';
import { CountryFlag } from './CountryFlag';

interface PhoneCountryInputProps {
  id?: string;
  label?: string;
  value: string;
  onChange: (combinedPhone: string) => void;
  disabled?: boolean;
  placeholder?: string;
  helperText?: string;
  autoComplete?: string;
}

// Sort longest dial codes first (+994, +971 before +90/+7/+1) so parsing is unambiguous
const SORTED_COUNTRIES = [...PHONE_COUNTRIES].sort(
  (a, b) => b.dialCode.length - a.dialCode.length,
);

export function splitPhoneCountry(raw: string): { dialCode: string; local: string } {
  const clean = String(raw || '').replace(/\s+/g, '');
  if (!clean) {
    return { dialCode: PHONE_COUNTRIES[0].dialCode, local: '' };
  }
  for (const c of SORTED_COUNTRIES) {
    if (clean.startsWith(c.dialCode)) {
      return { dialCode: c.dialCode, local: clean.slice(c.dialCode.length) };
    }
  }
  return { dialCode: PHONE_COUNTRIES[0].dialCode, local: clean.replace(/^\+/, '') };
}

export function PhoneCountryInput({
  id,
  label,
  value,
  onChange,
  disabled = false,
  placeholder = 'xx-xxx-xx-xx',
  helperText,
  autoComplete = 'tel',
}: PhoneCountryInputProps) {
  const tr = useTr();
  const { dialCode, local } = splitPhoneCountry(value);
  const maskedLocal = formatPhoneMask(local);
  const selectedCountry =
    PHONE_COUNTRIES.find((c) => c.dialCode === dialCode) || PHONE_COUNTRIES[0];
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown, { passive: true });
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  function handleCodeChange(nextDial: string) {
    const cleanLocal = formatPhoneMask(local);
    onChange(cleanLocal ? `${nextDial}${cleanLocal}` : '');
    setOpen(false);
  }

  function handleLocalChange(e: React.ChangeEvent<HTMLInputElement>) {
    const nextMasked = formatPhoneMask(e.target.value, maskedLocal);
    if (!nextMasked) {
      onChange('');
      return;
    }
    onChange(`${dialCode}${nextMasked}`);
  }

  return (
    <div className="space-y-1.5">
      {label && (
        <label
          htmlFor={id}
          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
        >
          {label}
        </label>
      )}
      <div className="flex items-stretch gap-2">
        <div ref={containerRef} className="relative shrink-0">
          <button
            type="button"
            disabled={disabled}
            aria-label={tr('Country code')}
            aria-expanded={open}
            aria-haspopup="listbox"
            onClick={() => !disabled && setOpen((v) => !v)}
            className="flex h-full items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-bold text-slate-900 outline-none transition-colors hover:bg-slate-100 focus:border-blue-600 focus:bg-slate-50 disabled:opacity-60 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 dark:focus:border-blue-500 dark:focus:bg-slate-900"
          >
            <CountryFlag code={selectedCountry.code} />
            <span className="font-mono-num">{selectedCountry.dialCode}</span>
            <ChevronDown
              className={`h-3.5 w-3.5 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
            />
          </button>

          {open && !disabled && (
            <ul
              role="listbox"
              aria-label={tr('Country dial codes')}
              className="absolute left-0 top-full z-50 mt-1.5 max-h-60 min-w-[132px] overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-700 dark:bg-slate-900"
            >
              {PHONE_COUNTRIES.map((c) => {
                const isSelected = c.dialCode === selectedCountry.dialCode;
                return (
                  <li key={c.code} role="option" aria-selected={isSelected}>
                    <button
                      type="button"
                      onClick={() => handleCodeChange(c.dialCode)}
                      className={`flex w-full items-center justify-between gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-bold transition-colors ${
                        isSelected
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2">
                        <CountryFlag code={c.code} />
                        <span className="font-mono-num">{c.dialCode}</span>
                      </span>
                      {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <input
          id={id}
          type="tel"
          inputMode="numeric"
          maxLength={12}
          disabled={disabled}
          value={maskedLocal}
          placeholder={placeholder}
          autoComplete={autoComplete}
          onKeyDown={(e) => {
            if (e.key === ' ') e.preventDefault();
          }}
          onChange={handleLocalChange}
          onPaste={(e) => {
            e.preventDefault();
            const pasted = e.clipboardData.getData('text').replace(/\s+/g, '');
            const matched = SORTED_COUNTRIES.find((c) => pasted.startsWith(c.dialCode));
            if (matched) {
              const rest = formatPhoneMask(pasted.slice(matched.dialCode.length));
              onChange(rest ? `${matched.dialCode}${rest}` : '');
            } else {
              const rest = formatPhoneMask(pasted.replace(/^\+/, ''));
              onChange(rest ? `${dialCode}${rest}` : '');
            }
          }}
          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono-num text-base sm:text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-colors focus:border-blue-600 focus:bg-white disabled:opacity-60 dark:border-slate-800 dark:bg-slate-900 dark:text-white dark:focus:border-blue-500 dark:focus:bg-slate-900"
        />
      </div>
      {helperText && (
        <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
          {helperText}
        </p>
      )}
    </div>
  );
}
