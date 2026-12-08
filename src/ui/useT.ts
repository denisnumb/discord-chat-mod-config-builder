import { useCallback } from 'react';
import { translate } from '../i18n';
import { useStore } from '../store';

export type TFn = (key: string, vars?: Record<string, string | number>) => string;

export function useT(): TFn {
  const lang = useStore((s) => s.lang);
  return useCallback((key, vars) => translate(lang, key, vars), [lang]);
}
