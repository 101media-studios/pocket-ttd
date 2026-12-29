import { en, type TranslationDict } from './locales/en';
import { fi } from './locales/fi';

export type LocaleCode = 'en' | 'fi';

const dictionaries: Record<LocaleCode, TranslationDict> = { en, fi };
const STORAGE_KEY = 'pocket_ttd_locale';

let activeLocale: LocaleCode = loadInitialLocale();
const listeners = new Set<() => void>();

function loadInitialLocale(): LocaleCode {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'fi') return saved;
  } catch {
    // Ignore storage errors in private browsing
  }
  return 'en';
}

export function getLocale(): LocaleCode {
  return activeLocale;
}

export function setLocale(locale: LocaleCode): void {
  if (activeLocale === locale) return;
  activeLocale = locale;
  document.documentElement.lang = locale;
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
  const formatted = new Intl.NumberFormat(activeLocale === 'fi' ? 'fi-FI' : 'en-US', {
    maximumFractionDigits: 0
  }).format(Math.round(amount));
  return `$${formatted}`;
}

export function formatGameDate(year: number, monthIndex: number): string {
  const date = new Date(Date.UTC(year, monthIndex, 1));
  return new Intl.DateTimeFormat(activeLocale === 'fi' ? 'fi-FI' : 'en-US', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(date);
}
