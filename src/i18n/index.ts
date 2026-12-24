import 'intl-pluralrules';

import i18n, { changeLanguage, init, use as i18nUse } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { storage } from 'Util/Storage';

import type { Translations } from './en';

const loaders = {
  ru: () => require('./ru').default as Translations,
  uk: () => require('./uk').default as Translations,
  en: () => require('./en').default as Translations,
  es: () => require('./es').default as Translations,
  de: () => require('./de').default as Translations,
  fr: () => require('./fr').default as Translations,
  pl: () => require('./pl').default as Translations,
  be: () => require('./be').default as Translations,
  kk: () => require('./kk').default as Translations,
  tr: () => require('./tr').default as Translations,
  it: () => require('./it').default as Translations,
  pt: () => require('./pt').default as Translations,
};

const fallbackLocale = 'ru';
export const LANGUAGE_STORAGE_KEY = 'user-language';

export const transformKey = (key: string) => key.replace(/\s/g, '_').replace(/[!?,.:]/g, '_');

const convertResource = (obj: Record<string, string>) => {
  return Object.fromEntries(Object.entries(obj).map(([key, value]) => [transformKey(key), value]));
};

const resource = (lang: Language) => ({ general: convertResource(loaders[lang]()) });

export type Language = keyof typeof loaders;

export const isSupportedLanguage = (lang: string): lang is Language => {
  return Object.keys(loaders).includes(lang);
};

/**
 * Get stored user language
 */
export const getStoredLanguage = (): Language => {
  try {
    const savedLanguage = storage.getConfigStorage().loadString(LANGUAGE_STORAGE_KEY);
    if (savedLanguage && isSupportedLanguage(savedLanguage)) {
      return savedLanguage;
    }
  } catch (error) {
    console.error('Error reading language from storage:', error);
  }

  return fallbackLocale;
};

/**
 * Function to change language in the app and save it
 */
export const setLanguage = async (lang: Language) => {
  try {
    storage.getConfigStorage().saveString(LANGUAGE_STORAGE_KEY, lang);
    if (!i18n.hasResourceBundle(lang, 'general')) {
      i18n.addResourceBundle(lang, 'general', resource(lang).general);
    }
    await changeLanguage(lang);
  } catch (error) {
    console.error('Error saving language to storage:', error);
  }
};

/**
 * Get language currently used by the app
 */
export const getCurrentLanguage = (): Language => {
  const lang = i18n.resolvedLanguage ?? i18n.language;

  if (lang && isSupportedLanguage(lang)) {
    return lang;
  }

  return getStoredLanguage();
};

export const initI18n = async () => {
  i18nUse(initReactI18next);

  const savedLng = getStoredLanguage();

  await init({
    resources: {
      [fallbackLocale]: resource(fallbackLocale),
      ...(savedLng === fallbackLocale ? {} : { [savedLng]: resource(savedLng) }),
    },
    lng: savedLng,
    fallbackLng: fallbackLocale,
    interpolation: {
      escapeValue: false,
    },
  });

  return i18n;
};

/**
 * Builds up valid keypaths for translations.
 */
export type TxKeyPath = RecursiveKeyOf<Translations>

// via: https://stackoverflow.com/a/65333050
type RecursiveKeyOf<TObj extends object> = {
  [TKey in keyof TObj & (string | number)]: RecursiveKeyOfHandleValue<TObj[TKey], `${TKey}`, true>
}[keyof TObj & (string | number)]

type RecursiveKeyOfInner<TObj extends object> = {
  [TKey in keyof TObj & (string | number)]: RecursiveKeyOfHandleValue<TObj[TKey], `${TKey}`, false>
}[keyof TObj & (string | number)]

type RecursiveKeyOfHandleValue<
  TValue,
  Text extends string,
  IsFirstLevel extends boolean,
> = TValue extends any[]
  ? Text
  : TValue extends object
    ? IsFirstLevel extends true
      ? Text | `${Text}:${RecursiveKeyOfInner<TValue>}`
      : Text | `${Text}.${RecursiveKeyOfInner<TValue>}`
    : Text