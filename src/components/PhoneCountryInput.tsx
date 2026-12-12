import React from 'react';
import { PHONE_COUNTRIES } from '../types';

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
  placeholder = 'xxxxxxxx',
  helperText,
  autoComplete = 'tel',
}: PhoneCountryInputProps) {
  const { dialCode, local } = splitPhoneCountry(value);

  function handleCodeChange(nextDial: string) {
    const cleanLocal = local.replace(/\s+/g, '');
    onChange(cleanLocal ? `${nextDial}${cleanLocal}` : '');
  }

  function handleLocalChange(e: React.ChangeEvent<HTMLInputElement>) {
    const stripped = e.target.value.replace(/\s+/g, '');
    if (!stripped) {
      onChange('');
      return;
    }
    onChange(`${dialCode}${stripped}`);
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
        <select
          aria-label="Country code"
          disabled={disabled}
          value={dialCode}
          onChange={(e) => handleCodeChange(e.target.value)}
          className="shrink-0 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2.5 text-sm font-bold text-slate-900 outline-none transition-colors focus:border-blue-600 focus:bg-white disabled:opacity-60 dark:border-slate-800 dark:bg-slate-900 dark:text-white dark:focus:border-blue-500"
        >
          {PHONE_COUNTRIES.map((c) => (
            <option key={c.code} value={c.dialCode}>
              {c.flag} {c.dialCode}
            </option>
          ))}
        </select>

        <input
          id={id}
          type="tel"
          disabled={disabled}
          value={local}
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
              onChange(pasted);
            } else {
              onChange(pasted ? `${dialCode}${pasted.replace(/^\+/, '')}` : '');
            }
          }}
          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-colors focus:border-blue-600 focus:bg-white disabled:opacity-60 dark:border-slate-800 dark:bg-slate-900 dark:text-white dark:focus:border-blue-500 dark:focus:bg-slate-900"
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
