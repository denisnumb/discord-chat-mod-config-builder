import { useRef, useState } from 'react';
import { NAMED_COLORS, parseColor, toHex } from '../../core';
import type { TFn } from '../useT';

/** The spelling the builder writes for a picked color: a name when it is one of the 16, else #rrggbb. */
export function spell(value: number): string {
  const name = Object.entries(NAMED_COLORS).find(([, v]) => v === value)?.[0];
  return name ?? toHex(value);
}

/**
 * A swatch button with a popover: the 16 chat colors, a free color input and a hex field.
 * `value` is any color spelling (or null); `onPick` receives the spelling to write.
 */
export function ColorButton({ value, onPick, t, label }: { value: string | null; onPick: (spelling: string) => void; t: TFn; label?: string }) {
  const [open, setOpen] = useState(false);
  const [hex, setHex] = useState('');
  const rootRef = useRef<HTMLSpanElement>(null);
  const current = value !== null ? parseColor(value) : null;

  const pick = (n: number) => { onPick(spell(n)); setOpen(false); };
  const commitHex = () => {
    const m = /^#?([0-9a-fA-F]{6})$/.exec(hex.trim());
    if (m) { pick(parseInt(m[1], 16)); setHex(''); }
  };

  return (
    <span className="color-btn" ref={rootRef}
      onBlur={(e) => { if (!rootRef.current?.contains(e.relatedTarget as Node | null)) setOpen(false); }}
      onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}>
      <button type="button" className="btn btn-small color-swatch-btn" aria-expanded={open} aria-haspopup="true"
        title={label ?? t('color.pick')} aria-label={label ?? t('color.pick')} onClick={() => setOpen((o) => !o)}>
        <span className="swatch" style={{ background: current !== null ? toHex(current) : 'transparent' }} />
        {label && <span>{label}</span>}
      </button>
      {open && (
        <div className="color-pop" role="dialog" aria-label={t('color.pick')}>
          <div className="swatches">
            {Object.entries(NAMED_COLORS).map(([name, n]) => (
              <button key={name} type="button" className="swatch swatch-btn" title={name} aria-label={name}
                style={{ background: toHex(n) }} onClick={() => pick(n)} />
            ))}
          </div>
          <label className="color-free">
            <span>{t('color.custom')}</span>
            <input type="color" value={current !== null ? toHex(current) : '#ffffff'} onChange={(e) => onPick(spell(parseInt(e.target.value.slice(1), 16)))} />
          </label>
          <div className="color-hex">
            <input className="input input-mono" value={hex} placeholder="#rrggbb" spellCheck={false} aria-label="hex"
              onChange={(e) => setHex(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commitHex(); } }} />
            <button type="button" className="btn btn-small" onClick={commitHex}>OK</button>
          </div>
        </div>
      )}
    </span>
  );
}
