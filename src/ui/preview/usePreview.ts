import { useEffect, useMemo, useState } from 'react';
import { effectiveValue, getSchema } from '../../core';
import { buildEnv, commonValue, type PreviewEnv } from '../../preview/env';
import type { Translate } from '../../preview/component';
import { loadTranslate } from '../../preview/locale';
import { useStore } from '../../store';

/** Preview environment built from the current common config; null until the locale slice is loaded. */
export function usePreviewEnv(): PreviewEnv | null {
  const model = useStore((s) => s.models.common);
  const sample = useStore((s) => s.sample);
  const locale = String(commonValue(model, '', 'modLocale') ?? 'en_us');
  const [translate, setTranslate] = useState<Translate | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let alive = true;
    loadTranslate(locale).then((t) => alive && setTranslate(() => t));
    return () => { alive = false; };
  }, [locale]);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);

  return useMemo(() => (translate ? buildEnv(model, translate, sample, now) : null), [model, translate, sample, now]);
}

/** Current effective raw value of any style parameter of the common config. */
export function useStyleGetter(): (key: string) => string {
  const model = useStore((s) => s.models.common);
  return useMemo(() => {
    const defs = new Map(getSchema('common').sections.flatMap((sec) => sec.params.map((p) => [p.key, { p, sec: sec.id }] as const)));
    return (key: string) => {
      const d = defs.get(key);
      if (!d) return '';
      return String(effectiveValue(d.p, model.values[d.sec]?.[key]));
    };
  }, [model]);
}
