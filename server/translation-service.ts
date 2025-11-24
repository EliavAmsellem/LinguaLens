import axios from 'axios';

export type SupportedLanguage = 'en' | 'he' | 'ar' | 'ru' | 'fr' | 'es';

export const LANGUAGE_NAMES: Record<SupportedLanguage, string> = {
  en: 'English',
  he: 'Hebrew',
  ar: 'Arabic',
  ru: 'Russian',
  fr: 'French',
  es: 'Spanish'
};

interface TranslationCache {
  [key: string]: string;
}

class TranslationService {
  private cache: TranslationCache = {};

  private getCacheKey(text: string, targetLang: SupportedLanguage): string {
    return `${targetLang}:${text.substring(0, 100)}`;
  }

  async translate(text: string, targetLang: SupportedLanguage): Promise<string> {
    if (targetLang === 'en') {
      return text;
    }

    const cacheKey = this.getCacheKey(text, targetLang);
    if (this.cache[cacheKey]) {
      return this.cache[cacheKey];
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
        
        this.cache[cacheKey] = translatedText;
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
    if (targetLang === 'en') {
      return obj;
    }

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
    this.cache = {};
  }
}

export const translationService = new TranslationService();
