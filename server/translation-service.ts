import axios from 'axios';
import { createHash } from 'crypto';

export type SupportedLanguage = 'en' | 'he' | 'ar' | 'ru' | 'fr' | 'es';

export const LANGUAGE_NAMES: Record<SupportedLanguage, string> = {
  en: 'English',
  he: 'Hebrew',
  ar: 'Arabic',
  ru: 'Russian',
  fr: 'French',
  es: 'Spanish'
};

const MAX_CACHE_ENTRIES = 5000;

class TranslationService {
  private cache = new Map<string, string>();

  // Keyed on the full text: two paragraphs sharing a prefix must not share a translation.
  private getCacheKey(text: string, targetLang: SupportedLanguage): string {
    return `${targetLang}:${createHash('sha1').update(text).digest('base64')}`;
  }

  private remember(key: string, value: string): void {
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) this.cache.delete(oldestKey);
    }
    this.cache.set(key, value);
  }

  async translate(text: string, targetLang: SupportedLanguage): Promise<string> {
    if (!text.trim()) {
      return text;
    }
    const cacheKey = this.getCacheKey(text, targetLang);
    const cached = this.cache.get(cacheKey);
    if (cached !== undefined) {
      return cached;
    }

    try {
      const response = await axios.get('https://translate.googleapis.com/translate_a/single', {
        params: {
          client: 'gtx',
          sl: 'auto',
          tl: targetLang,
          dt: 't',
          q: text
        },
        timeout: 10000
      });

      if (response.data && Array.isArray(response.data[0])) {
        const translatedText = response.data[0]
          .map((item: any) => item[0])
          .join('');
        
        this.remember(cacheKey, translatedText);
        return translatedText;
      }

      return text;
    } catch (error) {
      console.error(`Translation error for ${targetLang}:`, error instanceof Error ? error.message : 'Unknown error');
      return text;
    }
  }

  async translateBatch(texts: string[], targetLang: SupportedLanguage): Promise<string[]> {
    return Promise.all(texts.map(text => this.translate(text, targetLang)));
  }

  async translateObject<T extends Record<string, any>>(
    obj: T,
    fields: (keyof T)[],
    targetLang: SupportedLanguage
  ): Promise<T> {

    const translated = { ...obj };
    
    for (const field of fields) {
      const value = obj[field];
      if (typeof value === 'string' && value.trim()) {
        translated[field] = await this.translate(value, targetLang) as any;
      }
    }

    return translated;
  }

  clearCache(): void {
    this.cache.clear();
  }
}

export const translationService = new TranslationService();
