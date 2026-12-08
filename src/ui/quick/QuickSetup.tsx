import { useEffect, type ReactNode } from 'react';
import { channelCategories, effectiveValue, getSchema } from '../../core';
import type { Guild, Issue, ParamDef, Value } from '../../core';
import { paramTitle } from '../../i18n';
import { discordSenderFor, renderDiscord, renderMinecraft } from '../../preview/engine';
import { useStore } from '../../store';
import { BooleanControl, LocaleControl, TextControl, UtcOffsetControl } from '../fields/controls';
import { IssueMessage } from '../IssueMessage';
import { fieldDomId } from '../nav';
import { DiscordMessage } from '../preview/DiscordMessage';
import { McChat } from '../preview/McChat';
import { ExtraFor } from '../preview/extras';
import { usePreviewEnv, useStyleGetter } from '../preview/usePreview';
import { RichText } from '../RichText';
import { useT } from '../useT';

const schema = getSchema('common');
const rootDef = (key: string) => schema.root.params.find((p) => p.key === key)!;
const sectionDef = (section: string, key: string) => schema.sections.find((s) => s.id === section)!.params.find((p) => p.key === key)!;
const guildDef = (key: string) => schema.guild!.params.find((p) => p.key === key)!;

/** Categories offered as "send to Discord" tiles; pinned status and the command log have their own switches. */
const TILE_CATEGORIES = channelCategories(schema).map((c) => c.key).filter((k) => k !== 'pinnedStatusMessageChannelId' && k !== 'commandLogChannelId');

export const QUICK_STEPS = ['bot', 'server', 'extras', 'done'] as const;

function QField({ def, path, value, onChange, issues, required, hint, children }: {
  def: ParamDef;
  path: string;
  value: Value | undefined;
  onChange: (v: Value | undefined) => void;
  issues: Issue[];
  required?: boolean;
  hint?: string;
  children?: (p: { id: string; invalid: boolean }) => ReactNode;
}) {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const id = fieldDomId(path);
  const mine = issues.filter((i) => i.path === path);
  const invalid = mine.some((i) => i.severity === 'error');
  const control = children
    ? children({ id, invalid })
    : def.kind === 'secret'
      ? <TextControl def={def} id={id} value={value} onChange={onChange} t={t} invalid={invalid} secret />
      : <TextControl def={def} id={id} value={value} onChange={onChange} t={t} invalid={invalid} />;
  return (
    <div className="qfield" id={`${id}-box`}>
      <label htmlFor={id} className="qfield-label">
        {paramTitle(lang, def)}
        {required && <span className="qfield-req">{t('quick.required')}</span>}
      </label>
      {control}
      {hint && <span className="qfield-hint" id={`${id}-desc`}><RichText text={hint} /></span>}
      {mine.filter((i) => i.severity !== 'info' && !(required && /empty$/i.test(i.code))).map((i, n) => <IssueMessage key={n} issue={i} />)}
    </div>
  );
}

function QToggle({ def, value, onChange, title, desc, children }: {
  def: ParamDef;
  value: Value | undefined;
  onChange: (v: Value | undefined) => void;
  title: string;
  desc: string;
  children?: ReactNode;
}) {
  const t = useT();
  const id = fieldDomId(`quick.${def.path}`);
  return (
    <div className="qtoggle">
      <div className="qtoggle-text">
        <label htmlFor={id} className="qtoggle-title">{title}</label>
        <span className="qtoggle-desc" id={`${id}-desc`}><RichText text={desc} /></span>
        {children}
      </div>
      <BooleanControl def={def} id={id} value={value} onChange={onChange} t={t} invalid={false} />
    </div>
  );
}

/** Live look of a chat message in Discord and of a Discord message in Minecraft. */
function QuickPreview() {
  const t = useT();
  const env = usePreviewEnv();
  const get = useStyleGetter();
  if (!env) return null;
  const key = env.webhook.enabled ? 'discordPlayerMessageWebhookStyle' : 'discordPlayerMessageStyle';
  const r = renderDiscord(key, get, env);
  const sender = discordSenderFor(key, get, env).sender;
  return (
    <section className="card" aria-labelledby="quick-preview">
      <h2 id="quick-preview" className="sample-title">{t('quick.preview')}</h2>
      <div className="dc-panel">{r.kind === 'json' && r.render.ok && <DiscordMessage sender={sender} body={r.render.body} now={env.now} />}</div>
      <span className="hint">{t('quick.preview.discord')}</span>
      <McChat component={renderMinecraft('minecraftDiscordMessagesStyle', get, env)} translate={env.translate} />
      <span className="hint">{t('quick.preview.minecraft')}</span>
    </section>
  );
}

export function QuickSetup({ issues, onExport }: { issues: Issue[]; onExport: () => void }) {
  const t = useT();
  const model = useStore((s) => s.models.common);
  const setValue = useStore((s) => s.setValue);
  const addGuild = useStore((s) => s.addGuild);
  const setGuildParam = useStore((s) => s.setGuildParam);
  const updateGuild = useStore((s) => s.updateGuild);
  const setMode = useStore((s) => s.setMode);
  const step = useStore((s) => Math.min(s.quickStep, QUICK_STEPS.length - 1));
  const setStep = useStore((s) => s.setQuickStep);

  // the quick setup edits the first server
  useEffect(() => {
    if (model.guilds.length === 0) addGuild();
  }, [model.guilds.length, addGuild]);
  const guild: Guild | undefined = model.guilds[0];
  if (!guild) return null;

  const root = model.values[''] ?? {};
  const sec = (s: string) => model.values[s] ?? {};
  const str = (def: ParamDef, v: Value | undefined) => String(effectiveValue(def, v)).trim();

  const required = [
    { key: 'token', ok: str(rootDef('discordBotToken'), root.discordBotToken) !== '', step: 0, label: paramTitle(useStore.getState().lang, rootDef('discordBotToken')) },
    { key: 'guild', ok: str(guildDef('guildId'), guild.params.guildId) !== '', step: 1, label: paramTitle(useStore.getState().lang, guildDef('guildId')) },
    { key: 'channel', ok: str(guildDef('defaultChannelId'), guild.params.defaultChannelId) !== '', step: 1, label: paramTitle(useStore.getState().lang, guildDef('defaultChannelId')) },
  ];
  const done = required.filter((r) => r.ok).length;
  const errors = issues.filter((i) => i.severity === 'error').length;

  const setOverride = (key: string, v: Value | undefined) =>
    updateGuild(guild.uid, (g) => {
      const overrides = { ...g.overrides };
      if (v === undefined) delete overrides[key];
      else overrides[key] = v;
      return { ...g, overrides };
    });

  const stepId = QUICK_STEPS[step];
  const logsOn = sec('logsConfig').serverLogsToDiscordEnabled === true;

  return (
    <main className="quick" id="main">
      <nav aria-label={t('quick.steps')}>
        <ol className="steps">
          {QUICK_STEPS.map((s, i) => {
            // a step counts as done only when its required fields are filled (extras have none)
            const isDone = i !== step && (s === 'bot' ? required[0].ok : s === 'server' ? required[1].ok && required[2].ok : s === 'extras' ? i < step : false);
            return (
              <li key={s}>
                <button type="button" className={`step-btn${i === step ? ' is-current' : isDone ? ' is-done' : ''}`}
                  aria-current={i === step ? 'step' : undefined} onClick={() => setStep(i)}>
                  <span className="step-num" aria-hidden="true">{isDone && i !== step ? '✓' : i + 1}</span>
                  {t(`quick.step.${s}`)}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="quick-grid">
        <div className="quick-main">
          <div>
            <div className="quick-kicker">{t('quick.stepOf', { n: step + 1, total: QUICK_STEPS.length })}</div>
            <h1 className="quick-title">{t(`quick.${stepId}.title`)}</h1>
            <p className="quick-lead"><RichText text={t(`quick.${stepId}.lead`)} /></p>
          </div>

          {stepId === 'bot' && (
            <section className="quick-card">
              <QField def={rootDef('discordBotToken')} path="discordBotToken" value={root.discordBotToken} issues={issues} required
                hint={t('quick.token.hint')} onChange={(v) => setValue('common', '', 'discordBotToken', v)} />
              <div className="quick-row">
                <QField def={rootDef('modLocale')} path="modLocale" value={root.modLocale} issues={issues} hint={t('quick.locale.hint')}
                  onChange={(v) => setValue('common', '', 'modLocale', v)}>
                  {({ id, invalid }) => <LocaleControl def={rootDef('modLocale')} id={id} value={root.modLocale} invalid={invalid} t={t}
                    onChange={(v) => setValue('common', '', 'modLocale', v)} />}
                </QField>
                <QField def={rootDef('utcOffsetHours')} path="utcOffsetHours" value={root.utcOffsetHours} issues={issues} hint={t('quick.offset.hint')}
                  onChange={(v) => setValue('common', '', 'utcOffsetHours', v)}>
                  {({ id, invalid }) => <UtcOffsetControl def={rootDef('utcOffsetHours')} id={id} value={root.utcOffsetHours} invalid={invalid} t={t}
                    onChange={(v) => setValue('common', '', 'utcOffsetHours', v)} />}
                </QField>
              </div>
              <QToggle def={rootDef('connectDiscordInSingleplayer')} value={root.connectDiscordInSingleplayer}
                title={t('quick.single.title')} desc={t('quick.single.desc')}
                onChange={(v) => setValue('common', '', 'connectDiscordInSingleplayer', v)} />
              <QToggle def={rootDef('enableBotPresenceStatus')} value={root.enableBotPresenceStatus} title={t('quick.presence.title')} desc={t('quick.presence.desc')}
                onChange={(v) => setValue('common', '', 'enableBotPresenceStatus', v)}>
                <ExtraFor path="enableBotPresenceStatus" />
              </QToggle>
            </section>
          )}

          {stepId === 'server' && (
            <>
              <section className="quick-card">
                <div className="quick-row">
                  <QField def={guildDef('guildId')} path="guilds[0].guildId" value={guild.params.guildId} issues={issues} required hint={t('quick.guild.hint')}
                    onChange={(v) => setGuildParam(guild.uid, 'guildId', v)} />
                  <QField def={guildDef('defaultChannelId')} path="guilds[0].defaultChannelId" value={guild.params.defaultChannelId} issues={issues} required
                    hint={t('quick.channel.hint')} onChange={(v) => setGuildParam(guild.uid, 'defaultChannelId', v)} />
                </div>
              </section>
              <section className="quick-card" aria-labelledby="quick-send">
                <h3 id="quick-send">{t('quick.send.title')}</h3>
                <div className="check-grid">
                  {TILE_CATEGORIES.map((key) => {
                    const v = guild.overrides[key];
                    const on = v !== '-1';
                    const custom = typeof v === 'string' && v !== '' && v !== '-1';
                    return (
                      <label key={key} className="check-tile">
                        <input type="checkbox" checked={on} onChange={(e) => setOverride(key, e.target.checked ? undefined : '-1')} />
                        <span>{t(`channel.${key}`)}{custom && <small>{t('quick.send.custom', { id: String(v) })}</small>}</span>
                      </label>
                    );
                  })}
                  <label className="check-tile">
                    <input type="checkbox" checked={effectiveValue(guildDef('enablePinnedStatusMessage'), guild.params.enablePinnedStatusMessage) === true}
                      onChange={(e) => setGuildParam(guild.uid, 'enablePinnedStatusMessage', e.target.checked ? undefined : false)} />
                    <span>{t('channel.pinnedStatusMessageChannelId')}</span>
                  </label>
                </div>
                <span className="hint">{t('quick.send.hint')}</span>
              </section>
              <section className="quick-card">
                <QToggle def={guildDef('enableSlashCommands')} value={guild.params.enableSlashCommands} title={t('quick.slash.title')} desc={t('quick.slash.desc')}
                  onChange={(v) => setGuildParam(guild.uid, 'enableSlashCommands', v)} />
              </section>
            </>
          )}

          {stepId === 'extras' && (
            <section className="quick-card">
              <QToggle def={sectionDef('webhookModeConfig', 'enableWebhookMode')} value={sec('webhookModeConfig').enableWebhookMode}
                title={t('quick.webhook.title')} desc={t('quick.webhook.desc')}
                onChange={(v) => setValue('common', 'webhookModeConfig', 'enableWebhookMode', v)} />
              <QToggle def={sectionDef('logsConfig', 'serverLogsToDiscordEnabled')} value={sec('logsConfig').serverLogsToDiscordEnabled}
                title={t('quick.logs.title')} desc={t('quick.logs.desc')}
                onChange={(v) => setValue('common', 'logsConfig', 'serverLogsToDiscordEnabled', v)}>
                {logsOn && (
                  <QField def={guildDef('serverLogsChannelId')} path="guilds[0].serverLogsChannelId" value={guild.params.serverLogsChannelId} issues={issues}
                    hint={t('quick.logs.channel')} onChange={(v) => setGuildParam(guild.uid, 'serverLogsChannelId', v)} />
                )}
              </QToggle>
              <QToggle def={sectionDef('logsConfig', 'commandLogEnabled')} value={sec('logsConfig').commandLogEnabled}
                title={t('quick.cmdlog.title')} desc={t('quick.cmdlog.desc')}
                onChange={(v) => setValue('common', 'logsConfig', 'commandLogEnabled', v)} />
            </section>
          )}

          {stepId === 'done' && (
            <section className="quick-card done-hero">
              <h3>{done === required.length && errors === 0 ? t('quick.done.ready') : t('quick.done.missing')}</h3>
              <ul className="ready-list">
                {required.map((r) => (
                  <li key={r.key}><span className={`ready-mark${r.ok ? ' is-ok' : ''}`} aria-hidden="true" />
                    {r.ok ? r.label : <button type="button" onClick={() => setStep(r.step)}>{t('quick.fill', { name: r.label })}</button>}
                  </li>
                ))}
              </ul>
              <p className="hint"><RichText text={t('quick.done.where')} /></p>
              <div className="quick-nav" style={{ justifyContent: 'flex-start' }}>
                <button type="button" className="btn btn-accent btn-large" onClick={onExport}>{t('quick.done.export')}</button>
                <button type="button" className="btn btn-large" onClick={() => setMode('full')}>{t('quick.done.full')}</button>
              </div>
            </section>
          )}

          <div className="quick-nav">
            <button type="button" className="btn btn-large" disabled={step === 0} onClick={() => setStep(step - 1)}>← {t('quick.back')}</button>
            {step < QUICK_STEPS.length - 1 && (
              <button type="button" className="btn btn-primary btn-large" onClick={() => setStep(step + 1)}>
                {t('quick.next', { name: t(`quick.step.${QUICK_STEPS[step + 1]}`) })} →
              </button>
            )}
          </div>
        </div>

        <aside className="quick-side">
          <section className="card" aria-labelledby="quick-ready">
            <h2 id="quick-ready" className="sample-title">{t('quick.ready')}</h2>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <div className="ready-bar" style={{ flex: 1 }} aria-hidden="true"><span style={{ width: `${(done / required.length) * 100}%` }} /></div>
              <strong>{done} / {required.length}</strong>
            </div>
            <ul className="ready-list">
              {required.map((r) => (
                <li key={r.key}><span className={`ready-mark${r.ok ? ' is-ok' : ''}`} aria-hidden="true" />
                  {r.ok ? r.label : <button type="button" onClick={() => setStep(r.step)}>{r.label}</button>}
                </li>
              ))}
            </ul>
          </section>
          <QuickPreview />
        </aside>
      </div>
    </main>
  );
}
