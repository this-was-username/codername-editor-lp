export const locales = ['en', 'ja'] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = 'en';

export const labels: Record<Locale, string> = { en: 'English', ja: '日本語' };
export const ogLocale: Record<Locale, string> = { en: 'en_US', ja: 'ja_JP' };
