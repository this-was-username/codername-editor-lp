import en from './en.json';
import ja from './ja.json';
import type { Locale } from './config';

export type Messages = typeof en;
const messages: Record<Locale, Messages> = { en, ja };
export const getMessages = (lang: Locale): Messages => messages[lang];
