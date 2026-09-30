import type { Lang } from '../config';
import type { ToolCopy } from './types';
import en from './en';

export const enCopy = en;
const all: Partial<Record<Lang, ToolCopy>> = { en };

export const copyFor = (lang: Lang): ToolCopy => all[lang] ?? en;
