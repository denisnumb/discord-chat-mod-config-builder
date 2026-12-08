import type { ParamDef } from '../core';
import { commentText } from '../core';

/** A UI language. To add one, drop a file exporting a `Lang` as default into ./lang/ - nothing else to change. */
export interface Lang {
  /** BCP-47-ish code, e.g. "en", "ru". */
  code: string;
  /** Name in its own language, shown in the switcher. */
  name: string;
  /** Interface strings. Missing keys fall back to English. */
  ui: Record<string, string>;
  /** Human-readable parameter titles by schema path. Missing ones fall back to English, then to the toml key. */
  titles?: Record<string, string>;
  /** Parameter descriptions by schema path ("logsConfig.serverLogsPattern"). Missing ones fall back to the mod's English comment. */
  params: Record<string, string>;
}

const modules = import.meta.glob<{ default: Lang }>('./lang/*.ts', { eager: true });
export const LANGS: Lang[] = Object.values(modules)
  .map((m) => m.default)
  .sort((a, b) => (a.code === 'en' ? -1 : b.code === 'en' ? 1 : a.code.localeCompare(b.code)));

const FALLBACK = 'en';
const byCode = (code: string) => LANGS.find((l) => l.code === code);

export function detectLang(): string {
  const nav = typeof navigator !== 'undefined' ? navigator.languages ?? [navigator.language] : [];
  for (const n of nav) {
    const base = n?.toLowerCase().split('-')[0];
    if (base && byCode(base)) return base;
  }
  return FALLBACK;
}

export function interpolate(text: string, vars?: Record<string, string | number>): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

export function translate(lang: string, key: string, vars?: Record<string, string | number>): string {
  const text = byCode(lang)?.ui[key] ?? byCode(FALLBACK)?.ui[key] ?? key;
  return interpolate(text, vars);
}

/** Localized description of a parameter, or the mod's own English comment. */
export function describeParam(lang: string, def: ParamDef): string {
  const own = byCode(lang)?.params[def.path];
  if (own) return own;
  return commentText(def.comment, { hideGenerated: true }).join('\n').trim();
}

export function hasTranslatedParam(lang: string, def: ParamDef): boolean {
  return Boolean(byCode(lang)?.params[def.path]);
}

/** Human-readable title of a parameter (falls back to English, then to the toml key). */
export function paramTitle(lang: string, def: ParamDef): string {
  return byCode(lang)?.titles?.[def.path] ?? byCode(FALLBACK)?.titles?.[def.path] ?? def.key;
}
