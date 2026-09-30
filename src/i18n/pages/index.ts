import type { Lang } from '../config';
import type { PagesCopy } from './types';
import en from './en';

const all: Record<Lang, PagesCopy> = { en };

export const pagesFor = (lang: Lang): PagesCopy => all[lang] ?? en;
