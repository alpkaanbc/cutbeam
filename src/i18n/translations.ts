import type { AppLanguage } from '../../electron/types';
import { asiaLocales } from './locales-asia';
import { euLocales } from './locales-eu';
import { LANGUAGE_OPTIONS, type LanguageOption, type Translations } from './types';

export type { LanguageOption, Translations };
export { LANGUAGE_OPTIONS };

export const translations: Record<AppLanguage, Translations> = {
  ...euLocales,
  ...asiaLocales,
};

export function getTranslations(lang: AppLanguage): Translations {
  return translations[lang] || translations.en;
}

export function getLanguageOption(lang: AppLanguage): LanguageOption {
  return LANGUAGE_OPTIONS.find((l) => l.code === lang) || LANGUAGE_OPTIONS[1];
}
