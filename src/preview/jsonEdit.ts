/** Small immutable helpers the visual embed builder uses to edit a message-template JSON. */
import { parseTemplateJson } from '../core/json';

export type Json = Record<string, unknown>;
export type Path = (string | number)[];

export function parseObject(src: string): { ok: true; obj: Json } | { ok: false; error: string } {
  try {
    const v = parseTemplateJson(src);
    if (v === null || typeof v !== 'object' || Array.isArray(v)) return { ok: false, error: 'JSON object expected' };
    return { ok: true, obj: v as Json };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** The format the mod writes itself: 4 spaces. */
export const stringify = (obj: Json) => JSON.stringify(obj, null, 4);

export function getPath(obj: unknown, path: Path): unknown {
  let cur: unknown = obj;
  for (const p of path) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string | number, unknown>)[p];
  }
  return cur;
}

const isEmptyObject = (v: unknown) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.keys(v as object).length === 0;

/**
 * Sets (or, for ''/undefined, removes) a value. Nested objects under `embed` (author, footer, ...) disappear
 * when they become empty; `embed` itself and array items stay.
 */
export function setPath(obj: Json, path: Path, value: unknown, depth = 0): Json {
  const [head, ...rest] = path;
  const clone: Json | unknown[] = Array.isArray(obj) ? [...obj] : { ...obj };
  const target = clone as Record<string | number, unknown>;
  if (rest.length === 0) {
    if (value === undefined || value === '') {
      if (Array.isArray(clone)) clone.splice(Number(head), 1);
      else delete target[head];
    } else target[head] = value;
    return clone as Json;
  }
  const child = target[head];
  const base = child !== null && typeof child === 'object' ? (child as Json) : {};
  const next = setPath(base, rest, value, depth + 1);
  if (isEmptyObject(next) && depth >= 1 && !Array.isArray(clone)) delete target[head];
  else target[head] = next;
  return clone as Json;
}

export function removeAt(obj: Json, path: Path, index: number): Json {
  const list = getPath(obj, path);
  if (!Array.isArray(list)) return obj;
  const next = list.filter((_, i) => i !== index);
  return setPath(obj, path, next.length ? next : undefined) as Json;
}

export function pushItem(obj: Json, path: Path, item: unknown): Json {
  const list = getPath(obj, path);
  return setPath(obj, path, [...(Array.isArray(list) ? list : []), item]);
}
