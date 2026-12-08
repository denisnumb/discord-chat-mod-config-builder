import { useCallback, useRef, useState } from 'react';
import { timestampTag } from '../../core';
import { isKnownPlaceholder, isTranslatable } from '../../preview/params';
import type { TFn } from '../useT';
import { TimestampPicker } from './TimestampPicker';

/**
 * Clickable list of available placeholders with a tooltip describing each one.
 * onInsert(name, text) inserts `text` (by default `{name}`). With `timestampPicker` the {timestamp} chip first asks
 * how Discord should show the time and inserts `<t:{timestamp}:STYLE>` (Discord styles only).
 */
export function PlaceholderChips({ names, t, onInsert, timestampPicker }: {
  names: string[];
  t: TFn;
  onInsert?: (name: string, text?: string) => void;
  timestampPicker?: boolean;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [picking, setPicking] = useState(false);
  const close = useCallback(() => setPicking(false), []);
  const describe = (n: string) => (isTranslatable(n) ? t('ph.translatable') : isKnownPlaceholder(n) ? t(`ph.${n}`) : '');
  const withPicker = (n: string) => timestampPicker && n === 'timestamp';
  return (
    <div className="chips" aria-label={t('field.placeholders')}>
      <span className="chips-label">{t('field.placeholders')}:</span>
      {names.map((n) =>
        onInsert ? (
          <button ref={withPicker(n) ? trigger : undefined} key={n} type="button" className={`chip chip-btn${withPicker(n) && picking ? ' is-open' : ''}`}
            title={withPicker(n) ? `${describe(n)} — ${t('ts.chipHint')}` : describe(n)}
            aria-haspopup={withPicker(n) ? 'dialog' : undefined} aria-expanded={withPicker(n) ? picking : undefined}
            data-ts-toggle={withPicker(n) ? '' : undefined}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => (withPicker(n) ? setPicking((v) => !v) : onInsert(n))}>
            <code>{`{${n}}`}</code>
          </button>
        ) : (
          <code key={n} className="chip" title={describe(n)}>{`{${n}}`}</code>
        ),
      )}
      {picking && onInsert && (
        <TimestampPicker anchor={trigger.current} t={t} onClose={close}
          onPick={(style) => { setPicking(false); onInsert('timestamp', style ? timestampTag(style) : undefined); }} />
      )}
    </div>
  );
}
