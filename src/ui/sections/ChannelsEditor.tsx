import { useEffect, useState } from 'react';
import { channelCategories, channelModeOf, effectiveValue, resolveChannel } from '../../core';
import type { ChannelMode, Guild, Issue, MapEntry, Schema, Value } from '../../core';
import { Field } from '../fields/Field';
import { IssueMessage } from '../IssueMessage';
import { fieldDomId } from '../nav';
import { useT } from '../useT';
import { RichText } from '../RichText';

interface RowProps {
  catKey: string;
  modChannel?: MapEntry;
  onRemove?: () => void;
  path: string;
  value: Value | undefined;
  defaultChannel: string;
  onChange: (v: Value | undefined) => void;
  issues: Issue[];
}

function ChannelRow({ catKey, path, value, defaultChannel, onChange, issues, modChannel, onRemove }: RowProps) {
  const t = useT();
  const id = fieldDomId(path);
  const label = modChannel ? modChannel.key : t(`channel.${catKey}`);
  const pinned = !modChannel && catKey === 'pinnedStatusMessageChannelId';
  // the mod ignores "-1" for the pinned message: it behaves like the main channel
  const rawMode: ChannelMode = pinned && channelModeOf(value) === 'disabled' ? 'main' : channelModeOf(value);
  const [forcedCustom, setForcedCustom] = useState(false);
  useEffect(() => {
    if (rawMode !== 'main') setForcedCustom(false);
  }, [rawMode]);
  const mode: ChannelMode = rawMode === 'custom' || forcedCustom ? 'custom' : rawMode;
  const resolved = resolveChannel(value, defaultChannel, catKey);
  const mine = issues.filter((i) => i.path === path);

  const choose = (m: ChannelMode) => {
    if (m === 'main') { setForcedCustom(false); onChange(undefined); }
    else if (m === 'disabled') { setForcedCustom(false); onChange('-1'); }
    else { setForcedCustom(true); if (rawMode !== 'custom') onChange(undefined); }
  };

  let result: string;
  if (mode === 'custom') result = resolved.id ? t('channels.result.custom', { id: resolved.id }) : t('channels.result.customEmpty');
  else if (!pinned && (resolved.mode === 'disabled' || rawMode === 'disabled')) result = t('channels.result.disabled');
  else if (modChannel) result = '';
  else result = resolved.id ? t('channels.result.main', { id: resolved.id }) : t('channels.result.mainEmpty');

  return (
    <div className={`channel-row${modChannel ? ' mod-channel-row' : ''}`} id={`${id}-box`}>
      <div className="channel-name">
        {!modChannel && <span>{label}</span>}
        <code className="muted-code">{catKey}</code>
      </div>
      <div className="segmented" role="radiogroup" aria-label={label}>
        {((pinned ? ['main', 'custom'] : ['main', 'disabled', 'custom']) as ChannelMode[]).map((m) => (
          <label key={m} className={`segment${mode === m ? ' is-on' : ''}`}>
            <input type="radio" name={id} id={m === 'main' ? id : undefined} checked={mode === m} onChange={() => choose(m)} />
            {modChannel && m === 'main' ? t('map.main') : t(`channels.mode.${m}`)}
          </label>
        ))}
      </div>
      {mode === 'custom' && (
        <input className="input input-mono channel-input" inputMode="numeric" placeholder={t('channels.idPlaceholder')}
          aria-label={label} aria-invalid={mine.some((i) => i.severity === 'error')}
          value={rawMode === 'custom' ? String(value) : ''} spellCheck={false} autoComplete="off" autoFocus={forcedCustom}
          onChange={(e) => onChange(e.target.value.trim() === '' ? undefined : e.target.value.trim())} />
      )}
      {result && <div className="channel-result">{result}</div>}
      {modChannel?.comment?.length ? <div className="hint mod-channel-comment">
        {modChannel.comment.map((line) => line.replace(/^#\s?/, '')).join(' ')}
      </div> : null}
      {onRemove && <button type="button" className="btn btn-danger btn-small mod-channel-remove" onClick={onRemove}>{t('perm.removeRole')}</button>}
      {mine.map((i, n) => <IssueMessage key={n} issue={i} />)}
    </div>
  );
}

export function ChannelsEditor({ schema, guild, base, issues, onChange }: {
  schema: Schema;
  guild: Guild;
  base: string;
  issues: Issue[];
  onChange: (key: string, v: Value | undefined) => void;
}) {
  const t = useT();
  const gs = schema.guild!;
  const defaultChannel = String(effectiveValue(gs.params.find((p) => p.key === 'defaultChannelId')!, guild.params.defaultChannelId));
  const dup = gs.overrides.params.find((p) => p.key === 'duplicateMessages')!;

  return (
    <div className="channels">
      <p className="note"><RichText text={t('channels.intro')} /></p>
      <Field def={dup} path={`${base}.channelOverrides.duplicateMessages`} value={guild.overrides.duplicateMessages}
        issues={issues} onChange={(v) => onChange('duplicateMessages', v)} />
      {channelCategories(schema).map((c) => (
        <ChannelRow key={c.key} catKey={c.key} path={`${base}.channelOverrides.${c.key}`} value={guild.overrides[c.key]}
          defaultChannel={defaultChannel} issues={issues} onChange={(v) => onChange(c.key, v)} />
      ))}
    </div>
  );
}

export function ModChannelsEditor({ guild, path, issues, onChange }: {
  guild: Guild;
  path: string;
  issues: Issue[];
  onChange: (update: (rows: MapEntry[]) => MapEntry[]) => void;
}) {
  const t = useT();
  return (
    <div className="channels" id={fieldDomId(path) + '-box'}>
      <p className="note">{t('map.modChannels.desc')}</p>
      {guild.modChannels.map((entry, index) => (
        <ChannelRow key={`${entry.key}:${index}`} catKey={entry.key} modChannel={entry} path={`${path}[${index}]`}
          value={entry.value} defaultChannel="" issues={issues}
          onChange={(value) => onChange((rows) => rows.map((row, i) => i === index ? { ...row, value: String(value ?? '') } : row))}
          onRemove={() => onChange((rows) => rows.filter((_, i) => i !== index))} />
      ))}
    </div>
  );
}
