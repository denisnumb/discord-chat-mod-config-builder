import { useEffect, useId, useRef, useState } from 'react';
import type { Issue, ParamDef, TableDef, Value } from '../../core';
import { hasMinecraftPreview, renderMinecraft } from '../../preview/engine';
import { useStore } from '../../store';
import { Field, isModified } from '../fields/Field';
import { McChatLine } from '../preview/McChat';
import { usePreviewEnv, useStyleGetter } from '../preview/usePreview';
import { RichText } from '../RichText';
import { useT } from '../useT';
import { groupToggleKey, type TabGroup } from './groups';

/** Minecraft groups: every variant's chat line at once, the active one highlighted; a click on a line opens its tab. */
function McLinesPreview({ defs, active, onPick, labels }: { defs: ParamDef[]; active: number; onPick: (i: number) => void; labels: string[] }) {
  const t = useT();
  const env = usePreviewEnv();
  const get = useStyleGetter();
  const enabled = useStore((s) => s.models.common.values.minecraftChatStyle?.enableMinecraftChatCustomization) === true;
  return (
    <div className="preview">
      <div className="preview-title">{t('preview.minecraft')}</div>
      {!env ? <div className="muted">…</div> : (
        <div className="mc-scene mc-lines">
          {defs.map((d, i) => (
            // mouse shortcut only: keyboard users switch with the tabs above
            <div key={d.key} className={`mc-line${i === active ? ' is-active' : ''}`} onClick={() => onPick(i)} data-key={d.key}>
              <span className="mc-line-bar" aria-hidden="true" />
              {hasMinecraftPreview(d.key)
                ? <McChatLine component={renderMinecraft(d.key, get, env)} translate={env.translate} />
                : <div className="mc-chat mc-empty">{t('preview.unsupported')}</div>}
              <span className="mc-line-tag">{labels[i]}</span>
            </div>
          ))}
        </div>
      )}
      {!enabled && <div className="hint"><RichText text={t('mc.customizationOff')} /></div>}
    </div>
  );
}

/**
 * Variants of one message in one box: tabs (with modified / problem / "in use" marks), the preview, and the editor of the
 * active variant. One open/closed state for the whole group; a jump to any of its parameters opens the right tab.
 */
export function TabGroupBox({ group, table, values, issues, onChange }: {
  group: TabGroup;
  table: TableDef;
  values: Record<string, Value | undefined>;
  issues: Issue[];
  onChange: (key: string, v: Value | undefined) => void;
}) {
  const t = useT();
  const uid = useId();
  const defs = group.keys.map((k) => table.params.find((p) => p.key === k)).filter((d): d is ParamDef => d !== undefined);
  const toggleKey = groupToggleKey(group.id);
  const open = useStore((s) => s.openStyles[toggleKey] === true);
  const setStyleOpen = useStore((s) => s.setStyleOpen);
  const focusPath = useStore((s) => s.focusPath);
  const webhook = useStore((s) => s.models.common.values.webhookModeConfig?.enableWebhookMode) === true;

  // regular/webhook pairs open on the variant the mod uses right now
  const usedIndex = group.webhookKey
    ? defs.findIndex((d) => (webhook ? d.key === group.webhookKey : d.key !== group.webhookKey))
    : -1;
  const focusedIndex = defs.findIndex((d) => d.path === focusPath);
  const [picked, setPicked] = useState<number | null>(focusedIndex >= 0 ? focusedIndex : null);
  const active = Math.min(defs.length - 1, picked ?? (usedIndex >= 0 ? usedIndex : 0));

  // a jump (issues panel, a link in a description) to one of our parameters: open the group on its tab
  useEffect(() => {
    if (focusedIndex < 0) return;
    setPicked(focusedIndex);
    if (!open) setStyleOpen(toggleKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusPath]);

  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const pick = (i: number, focus = false) => {
    setPicked(i);
    if (focus) tabRefs.current[i]?.focus();
  };
  const onKey = (e: React.KeyboardEvent) => {
    const last = defs.length - 1;
    const next = e.key === 'ArrowRight' ? (active === last ? 0 : active + 1)
      : e.key === 'ArrowLeft' ? (active === 0 ? last : active - 1)
      : e.key === 'Home' ? 0 : e.key === 'End' ? last : null;
    if (next === null) return;
    e.preventDefault();
    pick(next, true);
  };

  const labels = defs.map((d) => t(`tab.${d.key}`));
  const title = t(`tabs.${group.id}`);
  const def = defs[active];
  if (!def) return null;
  const tabId = (i: number) => `${uid}-tab-${i}`;
  const panelId = `${uid}-panel`;

  return (
    <section className="card tab-group" aria-label={title}>
      <div className="field-head">
        <div className="field-label">
          <h3 className="field-title">{title}</h3>
          <code className="field-key">{def.key}</code>
        </div>
        <button type="button" className="btn btn-small" aria-expanded={open} onClick={() => setStyleOpen(toggleKey, !open)}>
          {open ? t('field.collapse') : t('field.edit')}
        </button>
      </div>
      <p className="note"><RichText text={t(`tabs.${group.id}.desc`)} /></p>

      <div className="seg-tabs" role="tablist" aria-label={title} onKeyDown={onKey}>
        {defs.map((d, i) => {
          const mine = issues.filter((x) => x.path === d.path);
          const severity = mine.some((x) => x.severity === 'error') ? 'error' : mine.some((x) => x.severity === 'warning') ? 'warning' : null;
          const modified = isModified(d, values[d.key]);
          return (
            <button key={d.key} ref={(el) => { tabRefs.current[i] = el; }} type="button" role="tab" id={tabId(i)}
              aria-selected={i === active} aria-controls={panelId} tabIndex={i === active ? 0 : -1}
              className={`seg-tab${i === active ? ' is-on' : ''}`} onClick={() => pick(i)}>
              {labels[i]}
              {modified && <span className="dot" title={t('field.modified')} aria-label={t('field.modified')} />}
              {severity && <span className={`tab-issue is-${severity}`} title={t(`issues.${severity === 'error' ? 'errors' : 'warnings'}`)}
                aria-label={t(`issues.${severity === 'error' ? 'errors' : 'warnings'}`)}>!</span>}
              {i === usedIndex && <span className="tab-used">{t('tabs.used')}</span>}
            </button>
          );
        })}
      </div>

      {group.kind === 'minecraft' && <McLinesPreview defs={defs} active={active} onPick={(i) => pick(i)} labels={labels} />}

      <div role="tabpanel" id={panelId} aria-labelledby={tabId(active)}>
        <Field key={def.path} def={def} value={values[def.key]} issues={issues} embedded collapsed={!open}
          hidePreview={group.kind === 'minecraft'} onChange={(v) => onChange(def.key, v)} />
      </div>
    </section>
  );
}
