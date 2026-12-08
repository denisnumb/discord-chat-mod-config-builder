import { useEffect, useRef, useState } from 'react';
import { availablePlaceholders } from '../../core';
import { discordSenderFor, hasDiscordPreview, playerChatStyle, renderDiscord } from '../../preview/engine';
import { parseObject, stringify } from '../../preview/jsonEdit';
import { DiscordMessage } from '../preview/DiscordMessage';
import { usePreviewEnv, useStyleGetter } from '../preview/usePreview';
import type { ControlProps } from './controls';
import { EmbedBuilder, type InsertTarget } from './EmbedBuilder';
import { PlaceholderChips } from './PlaceholderChips';
import { replaceUndoable } from './undoable';
import { MAP_TEMPLATES } from '../../preview/mapTemplates';
import { RichText } from '../RichText';

type Mode = 'visual' | 'json';

/** Editor of a discord*Style parameter: visual embed builder / raw JSON / plain string, chips and a Discord-style preview. */
export function DiscordStyleEditor({ def, id, value, onChange, invalid, t, hidePreview, previewOnly }: ControlProps) {
  const isJson = def.kind === 'json-template';
  const defaultText = def.default as string;
  const stored = typeof value === 'string' ? value : '';
  const shown = stored !== '' ? stored : defaultText;
  const [draft, setDraft] = useState(shown);
  const [mode, setMode] = useState<Mode>('visual');
  const area = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);
  const target = useRef<InsertTarget | null>(null);

  useEffect(() => {
    if ((draft === '' ? defaultText : draft) !== shown) setDraft(shown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);

  const commit = (text: string) => {
    setDraft(text);
    onChange(text.trim() === '' || text === defaultText ? undefined : text);
  };

  const parsed = isJson ? parseObject(draft === '' ? defaultText : draft) : null;
  const visual = isJson && mode === 'visual' && parsed?.ok === true;

  const insert = (name: string, text?: string) => {
    const piece = text ?? `{${name}}`;
    if (visual && parsed?.ok && !target.current?.el.isConnected) {
      const content = typeof parsed.obj.content === 'string' ? parsed.obj.content : '';
      commit(stringify({ ...parsed.obj, content: content + piece }));
      return;
    }
    if (visual && target.current) {
      const { el, set } = target.current;
      const s = el.selectionStart ?? el.value.length;
      const e = el.selectionEnd ?? s;
      if (replaceUndoable(el, s, e, piece)) return;
      set(el.value.slice(0, s) + piece + el.value.slice(e));
      return;
    }
    const el = area.current;
    const s = el?.selectionStart ?? draft.length;
    const e = el?.selectionEnd ?? s;
    if (el && replaceUndoable(el, s, e, piece)) return;
    commit(draft.slice(0, s) + piece + draft.slice(e));
  };

  const env = usePreviewEnv();
  const get = useStyleGetter();
  const current = draft.trim() === '' ? defaultText : draft;
  const getWithDraft = (k: string) => (k === def.key ? current : get(k));
  const supported = hasDiscordPreview(def.key);
  const rendered = env && supported ? renderDiscord(def.key, getWithDraft, env) : null;
  const senderInfo = env ? discordSenderFor(def.key, getWithDraft, env) : null;

  const mapField = def.key === 'webMapLinkTemplate';
  const nick = def.key === 'nicknameTemplate';
  const item = def.key === 'discordItemDisplayStyle';
  const itemBody = item && rendered?.kind === 'json' && rendered.render.ok ? rendered.render.body : undefined;
  let preview = rendered;
  if (itemBody && env) {
    const message = /(?<!\\)\[i\]/.test(env.sample.message) ? env.sample.message : env.sample.message + ' [i]';
    const text = message.replace(/( ?)(\\)?\[i\]/g, (_, space: string, escaped: string) => {
      if (escaped) return space + '[i]';
      return itemBody.content ? space + itemBody.content : '';
    }).trim();
    const chatKey = playerChatStyle(env);
    const chat = renderDiscord(chatKey, get, { ...env, sample: { ...env.sample, message: text } });
    preview = chat;
    if (chat.kind === 'json' && chat.render.ok) {
      const body = chat.render.body;
      preview = { kind: 'json', render: { ok: true, body: { ...body, embeds: [...body.embeds, ...itemBody.embeds].slice(0, 10) } } };
    }
  }
  return (
    <div className="style-editor">
      {!previewOnly && <>
      {isJson && (
        <div className="tabs-mini" role="tablist" aria-label={t('dc.editorMode')}>
          <button type="button" role="tab" aria-selected={mode === 'visual'} className={`tab-mini${mode === 'visual' ? ' is-on' : ''}`} onClick={() => setMode('visual')}>{t('dc.visual')}</button>
          <button type="button" role="tab" aria-selected={mode === 'json'} className={`tab-mini${mode === 'json' ? ' is-on' : ''}`} onClick={() => setMode('json')}>JSON</button>
          {mode === 'json' && parsed?.ok && (
            <button type="button" className="btn btn-small" onClick={() => commit(stringify(parsed.obj))}>{t('dc.format')}</button>
          )}
        </div>
      )}

      {isJson && mode === 'visual' && parsed && !parsed.ok && <div className="issue issue-error" role="alert">{t('dc.visualUnavailable', { error: parsed.error })}</div>}

      {visual && parsed?.ok ? (
        <EmbedBuilder obj={parsed.obj} update={(o) => commit(stringify(o))} target={target} t={t} id={id} />
      ) : (
        <textarea id={id} ref={(el) => { area.current = el; }} className="input input-mono" spellCheck={false}
          rows={isJson ? Math.min(22, Math.max(6, draft.split('\n').length + 1)) : 2}
          value={draft} placeholder={defaultText} aria-invalid={invalid} aria-describedby={`${id}-desc`}
          onChange={(e) => commit(e.target.value)} />
      )}

      {mapField && <div className="chips">{Object.entries(MAP_TEMPLATES).map(([name, template]) =>
        <button key={name} type="button" className="chip chip-btn" onClick={() => commit(template)}>{name}</button>)}</div>}
      <PlaceholderChips names={availablePlaceholders(def).filter((name) => !def.hiddenPlaceholders?.includes(name))} t={t} onInsert={insert} timestampPicker={!mapField && !nick} />

      </>}

      {!hidePreview && (
      <div className="preview">
        <div className="preview-title">{nick ? t('preview.nick') : t('preview.discord')}</div>
        {!supported ? <div className="hint">{t('preview.unsupported')}</div> : !env || !preview || !senderInfo ? <div className="muted">…</div> : (
          <div className="dc-panel">
            {preview.kind === 'text' && <code className="dc-plain">{preview.text || '∅'}</code>}
            {preview.kind === 'json' && preview.render.ok && <DiscordMessage sender={senderInfo.sender} body={preview.render.body} now={env.now} />}
            {preview.kind === 'json' && !preview.render.ok && <div className="dc-error" role="alert">{t('dc.renderError', { error: preview.render.error })}</div>}
          </div>
        )}
        {senderInfo && !senderInfo.usedNow && <div className="hint"><RichText text={t(env?.webhook.enabled ? (def.key === 'discordGuildForwardedMessageStyle' ? 'dc.notUsedForwarded' : 'dc.notUsedWebhookOn') : 'dc.notUsedWebhookOff')} /></div>}
        {mapField && <div className="hint"><RichText text={t('map.preview.style')} /></div>}
        {def.key === 'discordXaeroWaypointStyle' && <div className="hint"><RichText text={t('map.preview.link')} /></div>}
        {!nick && !mapField && <div className="hint"><RichText text={t('preview.discordNote')} /></div>}
      </div>
      )}
    </div>
  );
}
