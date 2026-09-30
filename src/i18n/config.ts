/** The site is English only. The i18n layer stays so all copy keeps living in one dictionary. */
export const locales = ['en'] as const;
export type Lang = (typeof locales)[number];
export const defaultLang: Lang = 'en';

export const languages: Record<Lang, { name: string; english: string; hreflang: string; htmlLang: string; og: string }> = {
  en: { name: 'English', english: 'English', hreflang: 'en', htmlLang: 'en', og: 'en_US' },
};

export const isLang = (v: unknown): v is Lang => typeof v === 'string' && (locales as readonly string[]).includes(v);
