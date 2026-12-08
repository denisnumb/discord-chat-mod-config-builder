import { useEffect, type ReactNode } from 'react';
import { useStore } from '../../store';
import { discordSenderFor, renderDiscord, renderMinecraft } from '../../preview/engine';
import { McChat } from '../preview/McChat';
import { DiscordMessage } from '../preview/DiscordMessage';
import { usePreviewEnv, useStyleGetter } from '../preview/usePreview';
import { useT } from '../useT';
import { RichText } from '../RichText';

import { groupToggleKey, type StyleGroup } from './groups';
export { STYLE_GROUPS, groupOf } from './groups';
export type { StyleGroup } from './groups';

/** One preview for all parameters of a group (they are parts of one message). */
export function GroupPreview({ group }: { group: StyleGroup }) {
  const t = useT();
  const env = usePreviewEnv();
  const get = useStyleGetter();
  const anchor = group.keys[0];
  return (
    <div className="preview">
      <div className="preview-title">{t(group.kind === 'minecraft' ? 'preview.minecraft' : 'preview.discord')}</div>
      {!env ? <div className="muted">…</div> : group.kind === 'minecraft' ? (
        <McChat component={renderMinecraft(anchor, get, env)} translate={env.translate} />
      ) : (() => {
        const r = renderDiscord(anchor, get, env);
        const sender = discordSenderFor(anchor, get, env).sender;
        return (
          <div className="dc-panel">
            {r.kind === 'json' && r.render.ok && <DiscordMessage sender={sender} body={r.render.body} now={env.now} />}
            {r.kind === 'json' && !r.render.ok && <div className="dc-error" role="alert">{t('dc.renderError', { error: r.render.error })}</div>}
            {r.kind === 'text' && <code className="dc-plain">{r.text || '∅'}</code>}
          </div>
        );
      })()}
      <div className="hint"><RichText text={t(`group.${group.id}.note`)} /></div>
      {group.kind === 'discord' && <div className="hint"><RichText text={t('preview.discordNote')} /></div>}
    </div>
  );
}

export function GroupBox({ group, children }: { group: StyleGroup; children: ReactNode }) {
  const t = useT();
  const key = groupToggleKey(group.id);
  // every style group starts collapsed (title, description and the shared preview stay visible)
  const collapsible = true;
  const stored = useStore((s) => s.openStyles[key] === true);
  const setStyleOpen = useStore((s) => s.setStyleOpen);
  const focusPath = useStore((s) => s.focusPath);
  const open = !collapsible || stored;
  useEffect(() => {
    if (collapsible && !stored && focusPath && group.keys.some((k) => focusPath.endsWith(`.${k}`))) setStyleOpen(key, true);
  }, [collapsible, stored, focusPath, group.keys, key, setStyleOpen]);
  return (
    <section className="card style-group" aria-label={t(`group.${group.id}`)}>
      <div className="field-head">
        <h3>{t(`group.${group.id}`)}</h3>
        {collapsible && (
          <button type="button" className="btn btn-small" aria-expanded={open} onClick={() => setStyleOpen(key, !open)}>
            {open ? t('field.collapse') : t('field.edit')}
          </button>
        )}
      </div>
      <p className="note"><RichText text={t(`group.${group.id}.desc`)} /></p>
      <GroupPreview group={group} />
      {open && children}
    </section>
  );
}
