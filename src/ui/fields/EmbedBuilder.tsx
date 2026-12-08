import { useState, type MutableRefObject, type ReactNode } from 'react';
import { analyzeColor, toHex } from '../../core';
import { getPath, pushItem, removeAt, setPath, type Json, type Path } from '../../preview/jsonEdit';
import type { TFn } from '../useT';
import { ColorButton } from './ColorPicker';
import { Switch } from './controls';
import { RichText } from '../RichText';

export interface InsertTarget {
  el: HTMLInputElement | HTMLTextAreaElement;
  set: (value: string) => void;
}

interface Ctx {
  obj: Json;
  update: (next: Json) => void;
  target: MutableRefObject<InsertTarget | null>;
  t: TFn;
  /** Path (joined with ".") of the input that should get focus once (a block that was just added). */
  focus: string | null;
}

/** Localized label + the JSON key it writes (for people who know the Discord embed format). */
const Label = ({ text, jsonKey, extra }: { text: string; jsonKey: string; extra?: ReactNode }) => (
  <span className="eb-label">{text} <code className="eb-key">{jsonKey}</code>{extra}</span>
);

function TextField({ ctx, path, label, jsonKey, limit, multiline, id, onRemove }: {
  ctx: Ctx; path: Path; label: string; jsonKey: string; limit?: number; multiline?: boolean; id?: string; onRemove?: () => void;
}) {
  const raw = getPath(ctx.obj, path);
  const value = typeof raw === 'string' ? raw : raw === undefined ? '' : String(raw);
  const set = (v: string) => ctx.update(setPath(ctx.obj, path, v));
  const common = {
    id,
    value,
    spellCheck: false,
    autoFocus: ctx.focus === path.join('.'),
    onFocus: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => { ctx.target.current = { el: e.currentTarget, set }; },
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(e.target.value),
  };
  const count = Array.from(value).length;
  const over = limit !== undefined && count > limit;
  const counter = limit !== undefined ? <small className={over ? 'is-over' : undefined}> {count}/{limit}</small> : null;
  const input = multiline ? <textarea className="input input-mono" rows={3} {...common} /> : <input className="input input-mono" {...common} />;
  return (
    <div className={`eb-field${onRemove ? ' has-remove' : ''}`}>
      <label className="eb-field-label">
        <Label text={label} jsonKey={jsonKey} extra={counter} />
        {input}
      </label>
      {onRemove && <RemoveButton t={ctx.t} label={label} onClick={onRemove} />}
    </div>
  );
}

function RemoveButton({ t, label, onClick }: { t: TFn; label: string; onClick: () => void }) {
  return (
    <button type="button" className="btn btn-small eb-remove" aria-label={`${t('eb.remove')}: ${label}`} title={t('eb.remove')} onClick={onClick}>
      {t('eb.remove')}
    </button>
  );
}

function ColorField({ ctx }: { ctx: Ctx }) {
  const t = ctx.t;
  const raw = getPath(ctx.obj, ['embed', 'color']);
  const text = typeof raw === 'number' ? toHex(raw) : typeof raw === 'string' ? raw : '';
  const a = text ? analyzeColor(text) : null;
  const set = (v: string) => ctx.update(setPath(ctx.obj, ['embed', 'color'], v));
  return (
    <div className="eb-field">
      <Label text={t('eb.f.color')} jsonKey="color" />
      <div className="eb-color">
        <ColorButton value={text || null} t={t} onPick={(c) => set(c.startsWith('#') ? c.toUpperCase() : c)} />
        <input className="input input-mono" value={text} spellCheck={false} placeholder="#F1C40F" aria-label={t('eb.f.color')}
          onFocus={(e) => { ctx.target.current = { el: e.currentTarget, set }; }} onChange={(e) => set(e.target.value)} />
      </div>
      {a && a.value === null && <small className="is-over">{t('eb.colorInvalid')}</small>}
    </div>
  );
}

/** Optional parts of an embed, in the order they are shown. Title, description and color are always there. */
const OPTIONAL = ['url', 'timestamp', 'author', 'footer', 'thumbnail', 'image'] as const;
type Optional = (typeof OPTIONAL)[number];

/** First input of a block: focused right after the block is added. */
const FIRST_INPUT: Record<Optional, Path> = {
  url: ['embed', 'url'],
  timestamp: ['embed', 'timestamp'],
  author: ['embed', 'author', 'name'],
  footer: ['embed', 'footer', 'text'],
  thumbnail: ['embed', 'thumbnail', 'url'],
  image: ['embed', 'image', 'url'],
};

/** Visual editor of the `{ content, embed }` message JSON. */
export function EmbedBuilder({ obj, update, target, t, id }: { obj: Json; update: (o: Json) => void; target: MutableRefObject<InsertTarget | null>; t: TFn; id?: string }) {
  // Blocks added in this session but still empty: setPath drops empty values, so the JSON alone can't keep them open.
  const [added, setAdded] = useState<Optional[]>([]);
  const [focus, setFocus] = useState<string | null>(null);
  const ctx: Ctx = { obj, update, target, t, focus };
  const embed = getPath(obj, ['embed']);
  const hasEmbed = embed !== undefined && embed !== null && typeof embed === 'object';
  const fields = (getPath(obj, ['embed', 'fields']) as unknown[] | undefined) ?? [];
  const shown = (b: Optional) => getPath(obj, ['embed', b]) !== undefined || added.includes(b);

  const add = (b: Optional) => {
    setAdded((a) => [...a, b]);
    setFocus(FIRST_INPUT[b].join('.'));
    // the time of the message by default: what people almost always want there
    if (b === 'timestamp') update(setPath(obj, ['embed', 'timestamp'], '{datetime}'));
  };
  const remove = (b: Optional) => {
    setAdded((a) => a.filter((x) => x !== b));
    update(setPath(obj, ['embed', b], undefined));
  };
  const addField = () => {
    setFocus(['embed', 'fields', fields.length, 'name'].join('.'));
    update(pushItem(obj, ['embed', 'fields'], { name: '', value: '', inline: false }));
  };

  const group = (b: 'author' | 'footer', children: ReactNode) => (
    <div className="eb-group">
      <div className="eb-group-head">
        <b>{t(`eb.f.${b}`)} <code className="eb-key">{b}</code></b>
        <RemoveButton t={t} label={t(`eb.f.${b}`)} onClick={() => remove(b)} />
      </div>
      {children}
    </div>
  );

  return (
    <div className="embed-builder">
      <TextField ctx={ctx} path={['content']} label={t('eb.f.content')} jsonKey="content" limit={2000} multiline id={id} />
      <div className="eb-embed-bar">
        {hasEmbed ? (
          <button type="button" className="btn btn-small btn-danger" onClick={() => update(setPath(obj, ['embed'], undefined))}>{t('eb.removeEmbed')}</button>
        ) : (
          <button type="button" className="btn btn-small" onClick={() => update({ ...obj, embed: { description: '' } })}>＋ {t('eb.addEmbed')}</button>
        )}
      </div>
      {hasEmbed && (
        <fieldset className="eb-embed">
          <TextField ctx={ctx} path={['embed', 'title']} label={t('eb.f.title')} jsonKey="title" limit={256} />
          <TextField ctx={ctx} path={['embed', 'description']} label={t('eb.f.description')} jsonKey="description" limit={4096} multiline />
          <ColorField ctx={ctx} />

          {shown('url') && <TextField ctx={ctx} path={['embed', 'url']} label={t('eb.f.url')} jsonKey="url" onRemove={() => remove('url')} />}
          {shown('timestamp') && (
            <div className="eb-stack">
              <TextField ctx={ctx} path={['embed', 'timestamp']} label={t('eb.f.timestamp')} jsonKey="timestamp" onRemove={() => remove('timestamp')} />
              <small className="hint"><RichText text={t('eb.timestampHint')} /></small>
            </div>
          )}
          {shown('author') && group('author', <>
            <TextField ctx={ctx} path={['embed', 'author', 'name']} label={t('eb.f.name')} jsonKey="name" limit={256} />
            <TextField ctx={ctx} path={['embed', 'author', 'url']} label={t('eb.f.link')} jsonKey="url" />
            <TextField ctx={ctx} path={['embed', 'author', 'icon_url']} label={t('eb.f.icon')} jsonKey="icon_url" />
          </>)}
          {shown('footer') && group('footer', <>
            <TextField ctx={ctx} path={['embed', 'footer', 'text']} label={t('eb.f.text')} jsonKey="text" limit={2048} />
            <TextField ctx={ctx} path={['embed', 'footer', 'icon_url']} label={t('eb.f.icon')} jsonKey="icon_url" />
          </>)}
          {shown('thumbnail') && <TextField ctx={ctx} path={['embed', 'thumbnail', 'url']} label={t('eb.f.thumbnail')} jsonKey="thumbnail.url" onRemove={() => remove('thumbnail')} />}
          {shown('image') && <TextField ctx={ctx} path={['embed', 'image', 'url']} label={t('eb.f.image')} jsonKey="image.url" onRemove={() => remove('image')} />}

          {fields.length > 0 && (
            <div className="eb-group">
              <b>{t('eb.f.fields')} <code className="eb-key">fields</code> <small>{fields.length}/25</small></b>
              {fields.map((_, i) => (
                <div className="eb-item" key={i}>
                  <TextField ctx={ctx} path={['embed', 'fields', i, 'name']} label={t('eb.f.fieldName')} jsonKey="name" limit={256} />
                  <TextField ctx={ctx} path={['embed', 'fields', i, 'value']} label={t('eb.f.fieldValue')} jsonKey="value" limit={1024} multiline />
                  <Switch label={<>{t('eb.f.inline')} <code className="eb-key">inline</code></>} checked={getPath(obj, ['embed', 'fields', i, 'inline']) === true}
                    onChange={(on) => update(setPath(obj, ['embed', 'fields', i, 'inline'], on ? true : undefined))} />
                  {i === 0 && <small className="hint">{t('eb.inlineHint')}</small>}
                  <button type="button" className="btn btn-small" onClick={() => update(removeAt(obj, ['embed', 'fields'], i))}>{t('eb.removeField')}</button>
                </div>
              ))}
            </div>
          )}

          <div className="eb-add" role="group" aria-label={t('eb.addPart')}>
            {OPTIONAL.filter((b) => !shown(b)).map((b) => (
              <button key={b} type="button" className="btn btn-small" onClick={() => add(b)}>＋ {t(`eb.add.${b}`)}</button>
            ))}
            {fields.length < 25 && <button type="button" className="btn btn-small" onClick={addField}>＋ {t('eb.addField')}</button>}
          </div>
        </fieldset>
      )}
    </div>
  );
}
