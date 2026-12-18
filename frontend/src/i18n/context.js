import { createContext } from 'react';

const DEFAULT_CONTEXT = {
  t: (k, d) => d || k,
  i18n: { language: 'en', changeLanguage: () => {}, languages: ['en', 'am', 'om'] },
  currentLang: 'en',
  changeLanguage: () => {},
};

const GLOBAL_KEY = '__ETHIOTRIP_LANGUAGE_CONTEXT__';

export const LanguageContext =
  globalThis[GLOBAL_KEY] || (globalThis[GLOBAL_KEY] = createContext(DEFAULT_CONTEXT));
