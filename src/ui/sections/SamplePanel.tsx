import { useLayoutEffect, useRef, useState } from 'react';
import { SAMPLE_DIMENSIONS, type PreviewSample } from '../../preview/env';
import { useStore } from '../../store';
import { useT } from '../useT';
import { RichText } from '../RichText';
import { Select } from '../fields/Select';

/** Editable sample values; the rest (coordinates, player list, weapon...) are fixed in preview/env. */
const SHORT: (keyof PreviewSample)[] = ['player', 'prefix', 'suffix', 'team', 'member', 'user', 'guild'];
/** Messages: shown in full (the box grows with the text), but stay single-line like a real chat message. */
const LONG: (keyof PreviewSample)[] = ['message', 'discordMessage'];

const oneLine = (s: string) => s.replace(/\r?\n/g, ' ');

/** A textarea that wraps long text instead of scrolling it, grows to fit and refuses line breaks. */
function MessageInput({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.height = 'auto';
      if (el.scrollHeight > 0) el.style.height = `${el.scrollHeight + 3}px`;
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [value]);
  return (
    <textarea ref={ref} id={id} className="input sample-message" rows={1} value={value} spellCheck={false}
      onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
      onChange={(e) => onChange(oneLine(e.target.value))} />
  );
}

/** Fake data the previews run on. Shared by all style editors. */
export function SamplePanel() {
  const t = useT();
  const sample = useStore((s) => s.sample);
  const setSample = useStore((s) => s.setSample);
  const reset = useStore((s) => s.resetSample);
  // open on wide screens; on phones it would push the settings far down
  const [open, setOpen] = useState(() => typeof window === 'undefined' || !window.matchMedia?.('(max-width: 860px)').matches);
  return (
    <section className="sample-panel" aria-labelledby="sample-title">
      <h2 id="sample-title" className="sample-title sidebar-heading-lg">
        <button type="button" className="collapsible-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <span aria-hidden="true">{open ? '▾' : '▸'}</span> {t('sample.title')}
        </button>
      </h2>
      {open && <>
      <p className="note"><RichText text={t('sample.note')} /></p>
      <div className="sample-grid">
        {SHORT.map((k) => (
          <label key={k}>
            <span>{t(`sample.${k}`)}</span>
            <input className="input" value={String(sample[k])} spellCheck={false} onChange={(e) => setSample({ [k]: e.target.value })} />
          </label>
        ))}
        <div className="sample-field">
          <label htmlFor="sample-dimension">{t('sample.dimension')}</label>
          <Select id="sample-dimension" value={SAMPLE_DIMENSIONS.includes(sample.dimension) ? sample.dimension : 'Overworld'}
            options={SAMPLE_DIMENSIONS.map((d) => ({ value: d, label: d }))} onChange={(d) => setSample({ dimension: d })} />
        </div>
        <div className="sample-field">
          <label htmlFor="sample-death">{t('sample.death')}</label>
          <Select id="sample-death" value={sample.death} onChange={(d) => setSample({ death: d })}
            options={(['weapon', 'mob', 'environment'] as const).map((d) => ({ value: d, label: t(`sample.death.${d}`) }))} />
        </div>
        {LONG.map((k) => (
          <div key={k} className="sample-field is-wide">
            <label htmlFor={`sample-${k}`}>{t(`sample.${k}`)}</label>
            <MessageInput id={`sample-${k}`} value={String(sample[k])} onChange={(v) => setSample({ [k]: v })} />
          </div>
        ))}
      </div>
      <button type="button" className="link-btn" onClick={reset}>{t('sample.reset')}</button>
    </>}
    </section>
  );
}
