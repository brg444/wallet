import { Language } from './types'
import { en, type TranslationDict, type TranslationKey } from './i18n/en'

export type { TranslationDict, TranslationKey }
export type LanguageCode = 'en' | 'es' | 'pt'

/**
 * English loads eagerly at boot; Spanish and Portuguese load on demand via
 * dynamic import so English users do not download ~89 KB of extra copy on startup.
 * Callers reading `translations[lang]` synchronously always get a complete dict
 * (falling back to English until `loadLanguage` resolves).
 */
export const translations: Record<LanguageCode, TranslationDict> = {
  en,
  es: en,
  pt: en,
}

const loaded = new Set<LanguageCode>(['en'])
const pending = new Map<LanguageCode, Promise<void>>()
const listeners = new Set<() => void>()

const notify = () => {
  for (const listener of listeners) listener()
}

export function subscribeTranslations(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function languageCodeFor(language: Language | LanguageCode): LanguageCode {
  if (language === Language.Spanish) return 'es'
  if (language === Language.Portuguese) return 'pt'
  return 'en'
}

export function isLanguageLoaded(language: Language | LanguageCode): boolean {
  return loaded.has(languageCodeFor(language))
}

export function loadLanguage(language: Language | LanguageCode): Promise<void> {
  const code = languageCodeFor(language)
  if (loaded.has(code)) return Promise.resolve()
  const existing = pending.get(code)
  if (existing) return existing

  const promise = (
    code === 'es'
      ? import('./i18n/es').then((mod) => {
          translations.es = mod.es
        })
      : import('./i18n/pt').then((mod) => {
          translations.pt = mod.pt
        })
  )
    .then(() => {
      loaded.add(code)
      notify()
    })
    .finally(() => {
      pending.delete(code)
    })

  pending.set(code, promise)
  return promise
}

export function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    params[key] !== undefined ? String(params[key]) : match,
  )
}

export function getTranslationDict(language: Language): TranslationDict {
  return translations[languageCodeFor(language)]
}

export function translate(language: Language, key: string, params?: Record<string, string | number>): string {
  const dict = getTranslationDict(language)
  const template = key.split('.').reduce<unknown>((acc, part) => {
    if (acc && typeof acc === 'object' && part in (acc as Record<string, unknown>)) {
      return (acc as Record<string, unknown>)[part]
    }
    return undefined
  }, dict)
  if (typeof template !== 'string') return key
  return interpolate(template, params)
}
