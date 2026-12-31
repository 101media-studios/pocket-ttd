import { en, type TranslationDict } from './locales/en';
import { fa } from './locales/fa';
import { fi } from './locales/fi';

export type LocaleCode = 'en' | 'fi' | 'fa';
export const SUPPORTED_LOCALES: readonly LocaleCode[] = ['en', 'fi', 'fa'];

const dictionaries: Record<LocaleCode, TranslationDict> = { en, fi, fa };
const STORAGE_KEY = 'pocket_ttd_locale';

let activeLocale: LocaleCode = loadInitialLocale();
const listeners = new Set<() => void>();

applyDocumentLocale(activeLocale);

function loadInitialLocale(): LocaleCode {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'fi' || saved === 'fa') return saved;
  } catch {
    // Ignore storage errors in private browsing
  }
  if (typeof navigator !== 'undefined' && typeof navigator.language === 'string') {
    const lang = navigator.language.toLowerCase();
    if (lang.startsWith('fa')) return 'fa';
    if (lang.startsWith('fi')) return 'fi';
  }
  return 'en';
}

function applyDocumentLocale(locale: LocaleCode): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = locale;
  document.documentElement.dir = locale === 'fa' ? 'rtl' : 'ltr';
}

export function getLocale(): LocaleCode {
  return activeLocale;
}

export function getNextLocale(): LocaleCode {
  const idx = SUPPORTED_LOCALES.indexOf(activeLocale);
  return SUPPORTED_LOCALES[(idx + 1) % SUPPORTED_LOCALES.length];
}

export function getLocaleLabel(locale: LocaleCode): string {
  switch (locale) {
    case 'en':
      return 'EN';
    case 'fi':
      return 'FI';
    case 'fa':
      return 'فا';
  }
}

export function setLocale(locale: LocaleCode): void {
  if (activeLocale === locale) return;
  activeLocale = locale;
  applyDocumentLocale(locale);
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // Ignore storage errors
  }
  listeners.forEach((cb) => cb());
}

export function onLocaleChange(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function resolvePath(dict: TranslationDict, path: string): string | undefined {
  const parts = path.split('.');
  let current: unknown = dict;
  for (const part of parts) {
    if (current && typeof current === 'object' && part in current) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return typeof current === 'string' ? current : undefined;
}

export function t(key: string, params?: Record<string, string | number>): string {
  let text = resolvePath(dictionaries[activeLocale], key) ?? resolvePath(en, key) ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      text = text.replaceAll(`{${k}}`, String(v));
    }
  }
  return text;
}

export function formatCurrency(amount: number): string {
  const numberLocale =
    activeLocale === 'fa' ? 'fa-IR' : activeLocale === 'fi' ? 'fi-FI' : 'en-US';
  const formatted = new Intl.NumberFormat(numberLocale, {
    maximumFractionDigits: 0
  }).format(Math.round(amount));
  return activeLocale === 'fa' ? `⁦$${formatted}⁩` : `$${formatted}`;
}

export function formatGameDate(year: number, monthIndex: number): string {
  const date = new Date(Date.UTC(year, monthIndex, 1));
  const dateLocale =
    activeLocale === 'fa'
      ? 'fa-IR-u-ca-gregory'
      : activeLocale === 'fi'
        ? 'fi-FI'
        : 'en-US';
  return new Intl.DateTimeFormat(dateLocale, {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(date);
}
