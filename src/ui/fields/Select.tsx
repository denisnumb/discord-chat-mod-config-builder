import { useEffect, useId, useRef, useState } from 'react';
import { OptionPopup } from './OptionPopup';

export interface SelectOption<V extends string | number> {
  value: V;
  label: string;
  /** Options with the same group are listed under a small heading (in the given order). */
  group?: string;
}

interface Props<V extends string | number> {
  id?: string;
  value: V;
  options: SelectOption<V>[];
  onChange: (v: V) => void;
  className?: string;
  invalid?: boolean;
  describedBy?: string;
  ariaLabel?: string;
}

/**
 * A styled replacement of <select>: a button + a listbox popup (native option lists can't be styled).
 * Keyboard: Enter/Space/Alt+Down open, arrows/Home/End/type-ahead move, Enter picks, Escape/Tab close.
 */
export function Select<V extends string | number>({ id, value, options, onChange, className, invalid, describedBy, ariaLabel }: Props<V>) {
  const autoId = useId();
  const btnId = id ?? `sel-${autoId}`;
  const listId = `${btnId}-list`;
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const typed = useRef({ text: '', at: 0 });

  const current = options.findIndex((o) => o.value === value);
  const label = current >= 0 ? options[current].label : String(value);

  const show = () => {
    setActive(Math.max(0, current));
    setOpen(true);
  };
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) btn.current?.focus();
  };
  const pick = (i: number) => {
    const o = options[i];
    if (o && o.value !== value) onChange(o.value);
    close();
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!document.getElementById(listId)?.contains(t) && !btn.current?.contains(t)) close(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('mousedown', onDown);
    };
  }, [open, listId]);

  const onListKey = (e: React.KeyboardEvent) => {
    const last = options.length - 1;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(last, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
    else if (e.key === 'End') { e.preventDefault(); setActive(last); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(active); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Tab') close(false);
    else if (e.key.length === 1) {
      const now = Date.now();
      typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : '') + e.key.toLowerCase(), at: now };
      const i = options.findIndex((o) => o.label.toLowerCase().startsWith(typed.current.text));
      if (i >= 0) setActive(i);
    }
  };

  return (
    <>
      <button ref={btn} id={btnId} type="button" className={`input select-btn${className ? ` ${className}` : ''}`}
        aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined} aria-invalid={invalid}
        aria-describedby={describedBy} aria-label={ariaLabel}
        onClick={() => (open ? close() : show())}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); show(); }
        }}>
        <span className="select-value">{label}</span>
        <svg className="select-chevron" aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6l4 4 4-4" /></svg>
      </button>
      {open && <OptionPopup anchor={btn} id={listId} labelId={btnId} options={options} active={active}
        selected={value} onKeyDown={onListKey} onHighlight={setActive} onPick={pick} focusList />}
    </>
  );
}
