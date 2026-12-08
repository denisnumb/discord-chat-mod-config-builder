import { useEffect, useState } from 'react';
import { analyzeGradient, toHex } from '../../core';
import type { ParamDef, Value } from '../../core';
import { LOCALE_NAMES, MINECRAFT_LOCALES, MOD_TRANSLATED_LOCALES } from '../../core';
import { Select, type SelectOption } from './Select';
import { useCommandSuggestions } from './CommandSuggestions';
import type { TFn } from '../useT';
import { applyGradientToComponent, literal } from '../../preview/component';
import { McChat } from '../preview/McChat';
import { ColorButton } from './ColorPicker';

export interface ControlProps {
  def: ParamDef;
  id: string;
  /** Raw model value (undefined = not set, default is used). */
  value: Value | undefined;
  onChange: (v: Value | undefined) => void;
  t: TFn;
  invalid: boolean;
  /** Style editors: skip their own preview (a group shows one shared preview). */
  hidePreview?: boolean;
  /** Style editors: only the preview (collapsed Discord styles). */
  previewOnly?: boolean;
}

const describedBy = (id: string) => `${id}-desc`;

export function BooleanControl({ def, id, value, onChange, invalid }: ControlProps) {
  const checked = (value ?? def.default) as boolean;
  return (
    <label className="switch">
      <input id={id} type="checkbox" role="switch" checked={checked} aria-invalid={invalid}
        aria-describedby={describedBy(id)} onChange={(e) => onChange(e.target.checked === def.default ? undefined : e.target.checked)} />
      <span className="switch-track" aria-hidden="true"><span className="switch-thumb" /></span>
      <span className="switch-label">{checked ? 'true' : 'false'}</span>
    </label>
  );
}

export const clampToRange = (n: number, def: ParamDef): number =>
  def.range ? Math.min(def.range.max, Math.max(def.range.min, n)) : n;

/** A styled on/off switch (same look as boolean parameters). */
export function Switch({ checked, onChange, label, id }: { checked: boolean; onChange: (v: boolean) => void; label: React.ReactNode; id?: string }) {
  return (
    <label className="switch switch-inline">
      <input id={id} type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="switch-track" aria-hidden="true"><span className="switch-thumb" /></span>
      <span className="switch-text">{label}</span>
    </label>
  );
}

/**
 * Can typing more digits still bring `n` into the range? ("1" may become "15" for 5..300, "70000" can't fit 0..65535.)
 * More digits only move a number away from zero.
 */
export function canStillReachRange(n: number, def: ParamDef): boolean {
  if (!def.range) return true;
  if (n >= 0) return n <= def.range.max;
  return n >= def.range.min;
}

/**
 * Number input with a text draft so that "-", "" or a not-yet-complete number ("1" on the way to "15" with min 5)
 * can be typed without the model fighting back.
 * In range: stored as typed. Below the range but still reachable: kept as a draft (red), clamped when the field is left.
 * Hopelessly out of range (too many digits): clamped right away.
 */
export function NumberControl({ def, id, value, onChange, invalid }: ControlProps) {
  const model = typeof value === 'number' ? String(value) : '';
  const [draft, setDraft] = useState(model);
  useEffect(() => {
    // external change (reset, import): resync unless the draft already means the same number
    if (draft.trim() === '' ? model !== '' : Number(draft) !== Number(model || NaN)) setDraft(model);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model]);
  const store = (n: number) => onChange(n === def.default ? undefined : n);
  const isNumber = (s: string) => /^-?\d+$/.test(s);
  const pending = isNumber(draft) && clampToRange(Number(draft), def) !== Number(draft);
  return (
    <input id={id} className="input input-number" type="text" inputMode="numeric" value={draft}
      placeholder={String(def.default)} aria-invalid={invalid || pending} aria-describedby={describedBy(id)}
      onChange={(e) => {
        const s = e.target.value.replace(/\s+/g, '');
        // only digits, and a single "-" at the start when negative values are allowed
        const allowMinus = (def.range?.min ?? -1) < 0;
        if (!(allowMinus ? /^-?\d*$/ : /^\d*$/).test(s)) return;
        setDraft(s);
        if (s === '') return onChange(undefined);
        if (!isNumber(s)) return; // a lone "-": keep typing
        const n = Number(s);
        const clamped = clampToRange(n, def);
        if (clamped === n) return store(n);
        if (!canStillReachRange(n, def)) store(clamped);
        // else: incomplete number - wait for more digits or for blur
      }}
      onBlur={() => {
        if (!isNumber(draft)) return;
        const n = clampToRange(Number(draft), def);
        setDraft(String(n));
        store(n);
      }} />
  );
}

export function TextControl({ def, id, value, onChange, invalid, secret, t }: ControlProps & { secret?: boolean }) {
  const [shown, setShown] = useState(false);
  const text = typeof value === 'string' ? value : '';
  const placeholder = typeof def.default === 'string' ? def.default : '';
  return (
    <div className="input-row">
      <input id={id} className="input" type={secret && !shown ? 'password' : 'text'} value={text} placeholder={placeholder}
        autoComplete="off" spellCheck={false} aria-invalid={invalid} aria-describedby={describedBy(id)}
        inputMode={def.kind === 'snowflake' || def.kind === 'channel-override' ? 'numeric' : undefined}
        onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)} />
      {secret && (
        <button type="button" className="btn icon-btn eye-btn" aria-pressed={shown} aria-label={t(shown ? 'field.secretHide' : 'field.secretShow')}
          title={t(shown ? 'field.secretHide' : 'field.secretShow')} onClick={() => setShown((v) => !v)}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" />
            {shown && <path d="M4 4l16 16" />}
          </svg>
        </button>
      )}
    </div>
  );
}

const LOCALE_CHOICES = ['en_us', ...MINECRAFT_LOCALES.filter((l) => l !== 'en_us')];

/** The set of Minecraft locales is fixed - a list with the in-game names, mod-translated ones first. */
export function LocaleControl({ def, id, value, onChange, invalid, t }: ControlProps) {
  const current = (typeof value === 'string' && value.trim() !== '' ? value : (def.default as string)).trim();
  const opt = (l: string, group: string): SelectOption<string> => ({ value: l, label: LOCALE_NAMES[l] ? `${LOCALE_NAMES[l]} — ${l}` : l, group });
  const options = [
    ...(LOCALE_CHOICES.includes(current) ? [] : [{ value: current, label: current }]),
    ...MOD_TRANSLATED_LOCALES.map((l) => opt(l, t('field.localeGroupMod'))),
    ...LOCALE_CHOICES.filter((l) => !MOD_TRANSLATED_LOCALES.includes(l)).map((l) => opt(l, t('field.localeGroupOther'))),
  ];
  return (
    <div>
      <Select id={id} value={current} options={options} invalid={invalid} describedBy={describedBy(id)}
        onChange={(v) => onChange(v === def.default ? undefined : v)} />
    </div>
  );
}

/** commandLogMinPermissionLevel: Minecraft permission levels named by role. */
export function PermissionLevelControl({ def, id, value, onChange, invalid, t }: ControlProps) {
  const current = Number(typeof value === 'number' ? value : def.default);
  const options = [
    ...([0, 1, 2, 3, 4].includes(current) ? [] : [{ value: current, label: String(current) }]),
    ...[0, 1, 2, 3, 4].map((n) => ({ value: n, label: t(`level.${n}`) })),
  ];
  return <Select id={id} className="input-level" value={current} options={options} invalid={invalid} describedBy={describedBy(id)}
    onChange={(n) => onChange(n === def.default ? undefined : n)} />;
}

/** utcOffsetHours: every allowed offset with the time it gives right now. */
export function UtcOffsetControl({ def, id, value, onChange, invalid }: ControlProps) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const min = def.range?.min ?? -12;
  const max = def.range?.max ?? 14;
  const current = Number(typeof value === 'number' ? value : def.default);
  const label = (h: number) => {
    const d = new Date(now.getTime() + h * 3600_000);
    return `UTC${h >= 0 ? '+' : '−'}${Math.abs(h)} · ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
  };
  const options = Array.from({ length: max - min + 1 }, (_, i) => min + i).map((h) => ({ value: h, label: label(h) }));
  if (!options.some((o) => o.value === current)) options.unshift({ value: current, label: String(current) });
  return <Select id={id} className="input-level" value={current} options={options} invalid={invalid} describedBy={describedBy(id)}
    onChange={(h) => onChange(h === def.default ? undefined : h)} />;
}

export function EnumControl({ def, id, value, onChange, invalid }: ControlProps) {
  const options = def.enum ?? [];
  const raw = typeof value === 'string' ? value : (def.default as string);
  const match = options.find((o) => (def.enumIgnoreCase ? o.toLowerCase() === raw.trim().toLowerCase() : o === raw));
  const opts = [...(match ? [] : [{ value: raw, label: raw }]), ...options.map((o) => ({ value: o, label: o }))];
  return <Select id={id} className="input-level" value={match ?? raw} options={opts} invalid={invalid} describedBy={describedBy(id)}
    onChange={(v) => onChange(v === def.default ? undefined : v)} />;
}

/** Chips + input. Enter, comma or paste of several items adds them. */
export function TagControl({ def, id, value, onChange, t, invalid }: ControlProps) {
  const items = Array.isArray(value) ? value : [];
  const [draft, setDraft] = useState('');
  // "*" means "all commands" only in /cmd permission lists (not in commandLogIgnoredCommands)
  const wildcardList = def.kind === 'command-list' && def.path.includes('slashCommandPermissions');
  const hasWildcard = wildcardList && items.includes('*');
  const suggestions = useCommandSuggestions(id, draft, commit, {
    enabled: def.kind === 'command-list' && !hasWildcard,
    excluded: items,
  });
  function commit(raw: string) {
    // command names: the mod compares lowercase root names without "/"
    const norm = (x: string) => (def.kind === 'command-list' ? x.replace(/^\/+/, '').toLowerCase() : x);
    const parts = raw.split(/[\n,]/).map((s) => norm(s.trim())).filter(Boolean);
    suggestions.hide();
    if (parts.length === 0) return;
    if (wildcardList && (parts.includes('*') || items.includes('*'))) {
      // "*" already means every command - it replaces the list, and nothing else can be added next to it
      if (!items.includes('*')) onChange(['*']);
      setDraft('');
      return;
    }
    const next = [...items];
    for (const p of parts) if (!next.includes(p)) next.push(p);
    onChange(next.length === 0 || (def.default as string[]).join('\u0000') === next.join('\u0000') ? undefined : next);
    setDraft('');
  }
  const remove = (i: number) => {
    const next = items.filter((_, j) => j !== i);
    onChange(next);
  };
  return (
    <div className="tags" aria-invalid={invalid} onClick={(e) => { if (e.target === e.currentTarget) suggestions.input.ref.current?.focus(); }}>
      {items.map((it, i) => (
        <span className="tag" key={`${it}-${i}`}>
          <code>{it}</code>
          <button type="button" aria-label={t('field.tagRemove', { name: it })} onClick={() => remove(i)}>×</button>
        </span>
      ))}
      <input id={id} className="tags-input" value={draft} placeholder={hasWildcard ? t('perm.wildcardOnly') : items.length ? '' : t('field.tagAdd')}
        disabled={hasWildcard}
        autoComplete="off" spellCheck={false} aria-describedby={describedBy(id)}
        {...suggestions.input}
        onChange={(e) => {
          const text = e.target.value;
          if (/[,\n]/.test(text)) commit(text);
          else {
            setDraft(text);
            suggestions.show();
          }
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || suggestions.handleKey(e)) return;
          if (e.key === 'Enter') { e.preventDefault(); commit(draft); }
          else if (e.key === 'Backspace' && draft === '' && items.length) remove(items.length - 1);
        }}
        onBlur={() => commit(draft)}
        onPaste={(e) => {
          const text = e.clipboardData.getData('text');
          if (/[,\n]/.test(text)) { e.preventDefault(); commit(text); }
        }} />
      {wildcardList && !hasWildcard && (
        <button type="button" className="btn btn-small" onClick={(e) => { e.stopPropagation(); onChange(['*']); }}>
          {t(def.key === 'deny' ? 'perm.denyAll' : 'perm.allowAll')}
        </button>
      )}
      {suggestions.popup}
    </div>
  );
}

export function GradientControl({ def, id, value, onChange, invalid, t }: ControlProps) {
  const text = typeof value === 'string' ? value : '';
  const effective = text !== '' ? text : (def.default as string);
  const g = analyzeGradient(effective);
  const stops = (g.colors ?? (g.normalized ? analyzeGradient(g.normalized).colors : null)) ?? [];
  const css = stops.length === 1 ? `linear-gradient(90deg, ${toHex(stops[0])}, ${toHex(stops[0])})` : stops.length > 1 ? `linear-gradient(90deg, ${stops.map(toHex).join(', ')})` : 'none';
  const parts = (g.normalized ?? effective).split(';');
  const set = (list: string[]) => { const joined = list.join(';'); onChange(joined === def.default ? undefined : joined); };
  const sample = stops.length ? applyGradientToComponent(literal(SAMPLE_LINK), stops, (k) => k) : null;
  return (
    <div className="gradient-ctl">
      <input id={id} className="input input-mono" value={text} placeholder={def.default as string} spellCheck={false}
        aria-invalid={invalid} aria-describedby={describedBy(id)}
        onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)} />
      {(g.acceptedAsIs || g.normalized) && (
        <div className="stops">
          {parts.map((p, i) => (
            <span className="stop" key={i}>
              <ColorButton value={p} t={t} label={p} onPick={(c) => set(parts.map((x, j) => (j === i ? c : x)))} />
              {parts.length > 1 && <button type="button" className="btn btn-small" aria-label={t('gradient.removeStop')} onClick={() => set(parts.filter((_, j) => j !== i))}>×</button>}
            </span>
          ))}
          {parts.length < 10 && <button type="button" className="btn btn-small" onClick={() => set([...parts, parts[parts.length - 1] ?? 'white'])}>+ {t('gradient.addStop')}</button>}
        </div>
      )}
      <div className="gradient-bar" style={{ background: css }} aria-hidden="true" />
      {sample && <McChat component={sample} translate={(k) => k} />}
    </div>
  );
}

const SAMPLE_LINK = 'https://example.com/link';
