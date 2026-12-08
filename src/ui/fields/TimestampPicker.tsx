import { useEffect, useLayoutEffect, useId, useRef, useState } from 'react';
import { TIMESTAMP_STYLES, timestampTag, type TimestampStyle } from '../../core';
import { useStore } from '../../store';
import { formatDiscordTimestamp } from '../preview/discordMarkdown';
import type { TFn } from '../useT';

/** How a style looks to a reader using the UI language, for an event half a minute ago. */
export function useTimestampExamples(): Record<TimestampStyle, string> {
  const lang = useStore((s) => s.lang);
  const now = Date.now();
  const event = Math.floor(now / 1000) - 30;
  return Object.fromEntries(TIMESTAMP_STYLES.map((st) => [st, formatDiscordTimestamp(event, st, lang, now)])) as Record<TimestampStyle, string>;
}

/**
 * "How to show the time": the seven Discord timestamp styles with live examples. The moment is always the event's
 * own time (the mod substitutes {timestamp}), so unlike online generators there is no date input.
 * onPick(style) inserts <t:{timestamp}:style>, onPick(null) the bare number.
 */
export function TimestampPicker({ anchor, t, onPick, onClose }: { anchor: HTMLButtonElement | null; t: TFn; onPick: (style: TimestampStyle | null) => void; onClose: () => void }) {
  const [style, setStyle] = useState<TimestampStyle>('R');
  const examples = useTimestampExamples();
  const uid = useId();
  const box = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const popup = box.current;
    if (!anchor || !popup) return;
    const position = () => {
      const rect = anchor.getBoundingClientRect();
      popup.style.bottom = `${window.innerHeight - rect.top + 6}px`;
      popup.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - popup.offsetWidth - 8))}px`;
      popup.style.maxHeight = `${Math.max(64, rect.top - 14)}px`;
    };
    // Move the trigger down only when the visible area above it is too small.
    const space = anchor.getBoundingClientRect().top;
    const needed = Math.min(window.innerHeight * 0.65, popup.scrollHeight + 16);
    if (space > 0 && space < needed) window.scrollBy(0, space - needed);
    position();
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [anchor]);

  useEffect(() => {
    box.current?.querySelector<HTMLInputElement>('input[type="radio"]:checked')?.focus({ preventScroll: true });
    const onDown = (e: MouseEvent) => {
      const target = e.target as Element;
      // the {timestamp} chip toggles the picker itself
      if (box.current?.contains(target) || target.closest?.('[data-ts-toggle]')) return;
      onClose();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [onClose]);

  return (
    <div ref={box} className="ts-picker" role="dialog" aria-label={t('ts.title')}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); anchor?.focus({ preventScroll: true }); } }}>
      <div className="ts-picker-head">
        <b>{t('ts.title')}</b>
        <button type="button" className="btn btn-small" aria-label={t('ts.close')} onClick={onClose}>✕</button>
      </div>
      <p className="hint">{t('ts.note')}</p>
      <div className="ts-options" role="radiogroup" aria-label={t('ts.title')}>
        {TIMESTAMP_STYLES.map((st) => (
          <label key={st} className={`ts-option${st === style ? ' is-on' : ''}`}>
            <input type="radio" name={`${uid}-style`} value={st} checked={st === style} onChange={() => setStyle(st)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onPick(st); } }} />
            <span className="ts-option-text">
              <span className="ts-option-label">{t(`ts.style.${st}`)}</span>
              <span className="ts-example">{examples[st]}</span>
            </span>
            <code className="ts-code">:{st}</code>
          </label>
        ))}
      </div>
      <div className="ts-picker-foot">
        <code className="ts-snippet">{timestampTag(style)}</code>
        <button type="button" className="btn btn-accent btn-small" onClick={() => onPick(style)}>{t('ts.insert')}</button>
      </div>
      <p className="hint">{t('ts.rawHint')} <button type="button" className="link-btn" onClick={() => onPick(null)}>{t('ts.raw')}</button></p>
    </div>
  );
}

/** Under the "bare {timestamp}" warning: one click wraps it into a Discord timestamp. */
export function TimestampFix({ t, onFix }: { t: TFn; onFix: (style: TimestampStyle) => void }) {
  const examples = useTimestampExamples();
  const [all, setAll] = useState(false);
  const shown: TimestampStyle[] = all ? [...TIMESTAMP_STYLES] : ['R', 't', 'f'];
  return (
    <div className="ts-fix" role="group" aria-label={t('ts.fixLabel')}>
      <span>{t('ts.fixLabel')}</span>
      {shown.map((st) => (
        <button key={st} type="button" className="btn btn-small" title={timestampTag(st)} onClick={() => onFix(st)}>{examples[st]}</button>
      ))}
      {!all && <button type="button" className="link-btn" onClick={() => setAll(true)}>{t('ts.more')}</button>}
    </div>
  );
}
