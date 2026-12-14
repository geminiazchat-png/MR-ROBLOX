import type { SiteLanguage } from '../types';

export type NonAzLanguage = Exclude<SiteLanguage, 'az'>;
export type CatalogTranslations = Record<NonAzLanguage, string>;

export const C = (
  tr: string,
  en: string,
  de: string,
  ru: string,
  fr: string,
  zh: string,
  ja: string,
  ar: string,
): CatalogTranslations => ({ tr, en, de, ru, fr, zh, ja, ar });
