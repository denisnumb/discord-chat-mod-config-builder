import { useEffect, useRef, useState } from 'react';
import { availablePlaceholders } from '../../core';
import { hasMinecraftPreview, renderMinecraft } from '../../preview/engine';
import { McChat } from '../preview/McChat';
import { usePreviewEnv, useStyleGetter } from '../preview/usePreview';
import { useStore } from '../../store';
import { ColorButton } from './ColorPicker';
import type { ControlProps } from './controls';
import { PlaceholderChips } from './PlaceholderChips';
import { replaceUndoable } from './undoable';
import { RichText } from '../RichText';

interface Edit { text: string; start: number; end: number }

/** Editor of a minecraft*Style template: toolbar (markdown, colors, gradients), placeholder chips and a live chat preview. */
export function McStyleEditor({ def, id, value, onChange, invalid, t, hidePreview, previewOnly }: ControlProps) {
  const defaultText = def.default as string;
  const stored = typeof value === 'string' ? value : '';
  const shown = stored !== '' ? stored : defaultText;
  const [draft, setDraft] = useState(shown);
  const ref = useRef<HTMLTextAreaElement>(null);
  const pending = useRef<{ start: number; end: number } | null>(null);

  useEffect(() => {
    if ((draft === '' ? defaultText : draft) !== shown) setDraft(shown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);

  useEffect(() => {
    if (pending.current && ref.current) {
      const { start, end } = pending.current;
      ref.current.focus();
      ref.current.setSelectionRange(start, end);
      pending.current = null;
    }
  });

  const commit = (text: string) => {
    setDraft(text);
    onChange(text === '' || text === defaultText ? undefined : text);
  };

  const edit = (fn: (text: string, start: number, end: number) => Edit) => {
    const el = ref.current;
    const start = el?.selectionStart ?? draft.length;
    const end = el?.selectionEnd ?? draft.length;
    const r = fn(draft, start, end);
    // only [start, end) changes: insert it like typing so Ctrl+Z can undo it
    const piece = r.text.slice(start, r.text.length - (draft.length - end));
    if (el && replaceUndoable(el, start, end, piece)) {
      el.setSelectionRange(r.start, r.end);
      return;
    }
    pending.current = { start: r.start, end: r.end };
    commit(r.text);
  };

  /** Wraps the selection; with an empty selection puts the caret between the markers. */
  const wrap = (before: string, after: string) => edit((text, s, e) => ({
    text: text.slice(0, s) + before + text.slice(s, e) + after + text.slice(e),
    start: s + before.length,
    end: e + before.length,
  }));
  const insert = (piece: string) => edit((text, s, e) => ({ text: text.slice(0, s) + piece + text.slice(e), start: s + piece.length, end: s + piece.length }));

  const placeholders = availablePlaceholders(def);
  const env = usePreviewEnv();
  const get = useStyleGetter();
  const enabled = useStore((s) => s.models.common.values.minecraftChatStyle?.enableMinecraftChatCustomization) === true;

  // the preview shows the text being typed, other styles come from the model
  const getWithDraft = (k: string) => (k === def.key ? (draft === '' ? defaultText : draft) : get(k));

  const preview = !hidePreview && (
    <div className="preview">
      <div className="preview-title">{t('preview.minecraft')}</div>
      {!hasMinecraftPreview(def.key) ? <div className="hint">{t('preview.unsupported')}</div>
        : env ? <McChat component={renderMinecraft(def.key, getWithDraft, env)} translate={env.translate} /> : <div className="muted">…</div>}
      {!enabled && def.key !== 'minecraftDiscordMessagesStyle' && <div className="hint"><RichText text={t('mc.customizationOff')} /></div>}
    </div>
  );
  // collapsed: only the preview stays
  if (previewOnly) return preview || null;

  return (
    <div className="style-editor">
      <div className="toolbar" role="toolbar" aria-label={t('mc.toolbar')}>
        <button type="button" className="btn btn-small" title={t('mc.bold')} aria-label={t('mc.bold')} onClick={() => wrap('**', '**')}><b>B</b></button>
        <button type="button" className="btn btn-small" title={t('mc.italic')} aria-label={t('mc.italic')} onClick={() => wrap('*', '*')}><i>I</i></button>
        <button type="button" className="btn btn-small" title={t('mc.underline')} aria-label={t('mc.underline')} onClick={() => wrap('__', '__')}><u>U</u></button>
        <button type="button" className="btn btn-small" title={t('mc.strike')} aria-label={t('mc.strike')} onClick={() => wrap('~~', '~~')}><s>S</s></button>
        <button type="button" className="btn btn-small" title={t('mc.spoiler')} aria-label={t('mc.spoiler')} onClick={() => wrap('||', '||')}>▒</button>
        <span className="toolbar-sep" aria-hidden="true" />
        <ColorButton value={null} t={t} label={t('mc.color')} onPick={(c) => wrap(`<${c}>`, `<${c}/>`)} />
        <GradientButton t={t} onApply={(list) => wrap(`<${list}>`, '</>')} />
      </div>
      <textarea id={id} ref={ref} className="input input-mono" rows={Math.min(8, Math.max(2, draft.split('\n').length + 1))}
        value={draft} placeholder={defaultText} spellCheck={false} aria-invalid={invalid} aria-describedby={`${id}-desc`}
        onChange={(e) => commit(e.target.value)} />
      <PlaceholderChips names={placeholders} t={t} onInsert={(n) => insert(`{${n}}`)} />
      {preview}
    </div>
  );
}

function GradientButton({ onApply, t }: { onApply: (list: string) => void; t: ControlProps['t'] }) {
  const [open, setOpen] = useState(false);
  const [stops, setStops] = useState<string[]>(['red', 'blue']);
  return (
    <span className="color-btn">
      <button type="button" className="btn btn-small" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{t('mc.gradient')}</button>
      {open && (
        <div className="color-pop" role="dialog" aria-label={t('mc.gradient')}>
          <div className="stops">
            {stops.map((s, i) => (
              <span className="stop" key={i}>
                <ColorButton value={s} t={t} onPick={(c) => setStops(stops.map((x, j) => (j === i ? c : x)))} label={s} />
                {stops.length > 2 && <button type="button" className="btn btn-small" aria-label={t('gradient.removeStop')} onClick={() => setStops(stops.filter((_, j) => j !== i))}>×</button>}
              </span>
            ))}
            {stops.length < 10 && <button type="button" className="btn btn-small" onClick={() => setStops([...stops, 'white'])}>+ {t('gradient.addStop')}</button>}
          </div>
          <button type="button" className="btn btn-primary btn-small" onClick={() => { onApply(stops.join(';')); setOpen(false); }}>{t('mc.apply')}</button>
        </div>
      )}
    </span>
  );
}
