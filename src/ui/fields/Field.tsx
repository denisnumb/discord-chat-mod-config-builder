import { Fragment, useEffect, useState } from 'react';
import { effectiveValue, valuesEqual, wrapBareTimestamps } from '../../core';
import { TimestampFix } from './TimestampPicker';
import type { Issue, ParamDef, Value } from '../../core';
import { describeParam, hasTranslatedParam, paramTitle } from '../../i18n';
import { useStore } from '../../store';
import { fieldDomId } from '../nav';
import { useT } from '../useT';
import type { ControlProps } from './controls';
import {
  BooleanControl, EnumControl, GradientControl, LocaleControl, NumberControl, PermissionLevelControl, TagControl, TextControl, UtcOffsetControl,
} from './controls';
import { IssueMessage } from '../IssueMessage';
import { RichText } from '../RichText';
import { ExtraFor, HAS_EXTRA } from '../preview/extras';
import { DiscordStyleEditor } from './DiscordStyleEditor';
import { McStyleEditor } from './McStyleEditor';

const LIST_ITEM = /^\[!\]\s*-\s+(\S.*)$/;

type Block = { kind: 'p' | 'callout'; text: string; items?: string[] } | { kind: 'list'; items: string[] };

function toBlocks(lines: string[]): Block[] {
  const out: Block[] = [];
  for (const l of lines) {
    if (l.trim() === '') continue;
    const item = LIST_ITEM.exec(l);
    if (item) {
      const last = out[out.length - 1];
      // a list right after a warning belongs to it ("the bot needs these permissions:")
      if (last?.kind === 'callout') (last.items ??= []).push(item[1]);
      else if (last?.kind === 'list') last.items.push(item[1]);
      else out.push({ kind: 'list', items: [item[1]] });
    } else if (l.startsWith('[!]')) out.push({ kind: 'callout', text: l.replace(/^\[!\]\s*/, '') });
    else out.push({ kind: 'p', text: l });
  }
  return out;
}

function Description({ text, id }: { text: string; id: string }) {
  const t = useT();
  const lines = text.split('\n');
  const hasList = lines.some((l) => LIST_ITEM.test(l));
  const long = !hasList && (lines.length > 4 || text.length > 360);
  const [open, setOpen] = useState(false);
  const shown = long && !open ? lines.slice(0, 3) : lines;
  return (
    <div className="field-desc" id={id}>
      {toBlocks(shown).map((b, i) =>
        b.kind === 'list' ? (
          <details key={i} className="perm-details">
            <summary>{t('field.showList', { n: b.items.length })}</summary>
            <ul>{b.items.map((it, j) => <li key={j}><code>{it}</code></li>)}</ul>
          </details>
        ) : b.kind === 'callout' ? (
          <div key={i} className="callout">
            <RichText text={b.text} />
            {b.items && (
              <details className="perm-details">
                <summary>{t('field.showList', { n: b.items.length })}</summary>
                <ul>{b.items.map((it, j) => <li key={j}><code>{it}</code></li>)}</ul>
              </details>
            )}
          </div>
        ) : (
          <p key={i}><RichText text={b.text} /></p>
        ),
      )}
      {long && (
        <button type="button" className="link-btn" onClick={() => setOpen((v) => !v)}>
          {open ? t('field.showLess') : t('field.showMore')}
        </button>
      )}
    </div>
  );
}

const SecretControl = (p: ControlProps) => <TextControl {...p} secret />;

function controlFor(def: ParamDef): (p: ControlProps) => JSX.Element | null {
  switch (def.kind) {
    case 'boolean': return BooleanControl;
    case 'int':
      if (def.path === 'logsConfig.commandLogMinPermissionLevel') return PermissionLevelControl;
      if (def.path === 'utcOffsetHours') return UtcOffsetControl;
      return NumberControl;
    case 'enum': return EnumControl;
    case 'locale': return LocaleControl;
    case 'string-list':
    case 'command-list': return TagControl;
    case 'mc-template': return McStyleEditor;
    case 'json-template':
    case 'str-template': return DiscordStyleEditor;
    case 'color-gradient': return GradientControl;
    case 'secret': return SecretControl;
    default: return TextControl;
  }
}

function formatDefault(def: ParamDef): string | null {
  const d = def.default;
  if (def.kind === 'json-template' || def.kind === 'mc-template' || def.kind === 'str-template') return null;
  if (typeof d === 'string') return d === '' ? null : `“${d}”`;
  if (Array.isArray(d)) return d.length ? d.join(', ') : null;
  return String(d);
}

interface Props {
  def: ParamDef;
  value: Value | undefined;
  onChange: (v: Value | undefined) => void;
  issues: Issue[];
  /** Overrides the DOM path used for ids / issue lookup (guild fields). */
  path?: string;
  /** Style editors only: no own preview (shown by the group). */
  hidePreview?: boolean;
  /** Collapsed until opened: title + description only (Discord styles take a lot of room). */
  collapsible?: boolean;
  /** Inside a tab group: no card and no title row (the group shows them), only a small heading with the reset button. */
  embedded?: boolean;
  /** Collapse controlled from outside (tab groups keep one open/closed state for all their tabs). */
  collapsed?: boolean;
}

/** Is a value worth the "modified" marker? Fields whose default is empty (token, password...) are not flagged when filled in. */
export function isModified(def: ParamDef, value: Value | undefined): boolean {
  const changed = value !== undefined && !valuesEqual(effectiveValue(def, value), def.default);
  const emptyDefault = def.default === '' || (Array.isArray(def.default) && def.default.length === 0);
  return changed && !emptyDefault;
}

export function Field({ def, value, onChange, issues, path, hidePreview, collapsible, embedded, collapsed }: Props) {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const fullPath = path ?? def.path;
  const id = fieldDomId(fullPath);
  const Control = controlFor(def);
  const mine = issues.filter((i) => i.path === fullPath);
  const hasError = mine.some((i) => i.severity === 'error');
  const modified = isModified(def, value);
  const title = paramTitle(lang, def);
  // values picked from a fixed list / a color editor: "default", "range" and "empty uses default" say nothing new
  const choiceOnly = ['locale', 'enum', 'color-gradient'].includes(def.kind)
    || def.path === 'utcOffsetHours' || def.path === 'logsConfig.commandLogMinPermissionLevel';
  const openStored = useStore((s) => s.openStyles[fullPath] === true);
  const setStyleOpen = useStore((s) => s.setStyleOpen);
  const focusPath = useStore((s) => s.focusPath);
  const open = collapsed !== undefined ? !collapsed : !collapsible || openStored;
  // the issues panel may point into a collapsed editor
  useEffect(() => {
    if (collapsible && focusPath === fullPath && !openStored) setStyleOpen(fullPath, true);
  }, [collapsible, focusPath, fullPath, openStored, setStyleOpen]);
  const defaultText = formatDefault(def);
  const description = describeParam(lang, def);
  const blankUsesDefault =
    def.emptyMeansDefault && (value === undefined || value === '') && !(def.type === 'string[]');

  return (
    <div className={`field${embedded ? ' field-embedded' : ''}${modified ? ' is-modified' : ''}${hasError ? ' has-error' : ''}`} id={`${id}-box`}>
      {embedded ? (open && (
        <div className="field-head">
          <label htmlFor={id} className="field-sub">
            {title}
            {modified && <span className="dot" title={t('field.modified')} aria-label={t('field.modified')} />}
          </label>
          {modified && <button type="button" className="link-btn" onClick={() => onChange(undefined)}>{t('field.reset')}</button>}
        </div>
      )) : (
      <div className="field-head">
        <label htmlFor={id} className="field-label">
          <span className="field-title">
            {title}
            {modified && <span className="dot" title={t('field.modified')} aria-label={t('field.modified')} />}
          </span>
          <code className="field-key">{def.key}</code>
        </label>
        <div className="field-actions">
          {modified && (
            <button type="button" className="link-btn" onClick={() => onChange(undefined)}>{t('field.reset')}</button>
          )}
          {collapsible && (
            <button type="button" className="btn btn-small" aria-expanded={open} aria-controls={`${id}-body`} onClick={() => setStyleOpen(fullPath, !open)}>
              {open ? t('field.collapse') : t('field.edit')}
            </button>
          )}
        </div>
      </div>
      )}
      {description && (!embedded || open) && <Description text={description} id={`${id}-desc`} />}
      {!hasTranslatedParam(lang, def) && lang !== 'en' && description && (!embedded || open) && <div className="hint"><RichText text={t('field.untranslated')} /></div>}
      {open ? (
        <div className="field-control" id={`${id}-body`}>
          <Control def={def} id={id} value={value} onChange={onChange} t={t} invalid={hasError} hidePreview={hidePreview} />
        </div>
      ) : (
        // collapsed: the message preview stays, the editor is hidden
        <div className="field-control">
          <Control def={def} id={id} value={value} onChange={onChange} t={t} invalid={hasError} hidePreview={hidePreview} previewOnly />
        </div>
      )}
      {open && !choiceOnly && <div className="field-meta">
        {def.range && <span>{t('field.range', { min: def.range.min, max: def.range.max })}</span>}
        {defaultText !== null && def.type !== 'boolean' ? <span>{t('field.default', { value: defaultText })}</span> : null}
        {blankUsesDefault && defaultText !== null && <span>{t('field.emptyUsesDefault')}</span>}
      </div>}
      {mine.map((i, n) => (
        <Fragment key={n}>
          <IssueMessage issue={i} />
          {i.code === 'timestamp.bare' && typeof value === 'string' && <TimestampFix t={t} onFix={(st) => onChange(wrapBareTimestamps(value, st))} />}
        </Fragment>
      ))}
      {open && HAS_EXTRA.has(def.path) && <ExtraFor path={def.path} />}
    </div>
  );
}
