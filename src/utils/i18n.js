// Central translation helper.
// Usage: t('en'|'ar', 'errors.permission.default') -> string
// Supports {placeholder} interpolation: t(lang, 'language.changed', { language: 'Arabic' })

import en from '../locales/en.js';
import ar from '../locales/ar.js';

const LOCALES = { en, ar };
export const SUPPORTED_LANGUAGES = Object.keys(LOCALES);
export const DEFAULT_LANGUAGE = 'ar';

function resolvePath(obj, path) {
  return path.split('.').reduce((acc, key) => (acc && acc[key] !== undefined ? acc[key] : undefined), obj);
}

function interpolate(str, vars) {
  if (!vars) return str;
  return str.replace(/\{(\w+)\}/g, (match, key) => (vars[key] !== undefined ? vars[key] : match));
}

/**
 * Translate a key for a given language, falling back to English then the key itself.
 * @param {string} lang - 'en' or 'ar' (anything else falls back to 'en')
 * @param {string} key - dot-notation path, e.g. 'errors.permission.default'
 * @param {object} [vars] - values to interpolate into {placeholders}
 */
export function t(lang, key, vars = null) {
  const locale = LOCALES[lang] || LOCALES[DEFAULT_LANGUAGE];
  let value = resolvePath(locale, key);
  if (value === undefined) {
    value = resolvePath(LOCALES[DEFAULT_LANGUAGE], key);
  }
  if (value === undefined) {
    return key;
  }
  return interpolate(value, vars);
}

export function isSupportedLanguage(lang) {
  return SUPPORTED_LANGUAGES.includes(lang);
}

export default { t, isSupportedLanguage, SUPPORTED_LANGUAGES, DEFAULT_LANGUAGE };
