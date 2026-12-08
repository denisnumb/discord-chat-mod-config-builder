import { useEffect, useState, type ReactNode } from 'react';
import { clock, discordSenderFor, playerAvatarUrl, renderDiscord, samplePlayers } from '../../preview/engine';
import { commonValue, type PreviewEnv } from '../../preview/env';
import { javaFormat } from '../../preview/format';
import { commandLogDecision, previewServerLogs, sampleEvents } from '../../preview/logs';
import { useStore } from '../../store';
import { useT } from '../useT';
import { DiscordMessage } from './DiscordMessage';
import { usePreviewEnv, useStyleGetter } from './usePreview';
import { RichText } from '../RichText';
import { Select } from '../fields/Select';

function Box({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="preview">
      <div className="preview-title">{title}</div>
      {children}
    </div>
  );
}

const strVal = (section: string, key: string) => String(commonValue(useStore.getState().models.common, section, key) ?? '');

/** utcOffsetHours -> what {HH}:{MM}:{SS} show right now. */
export function TimePreview({ env }: { env: PreviewEnv }) {
  const t = useT();
  // ticks every second, independent of the (30 s) preview clock
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  const c = clock({ ...env, now });
  const utc = now.toISOString().slice(11, 19);
  return (
    <Box title={t('x.time.title')}>
      <div>{t('x.time.utc')}: <code>{utc}</code></div>
      <div><RichText text={t('x.time.local', { offset: `${env.utcOffsetHours >= 0 ? '+' : ''}${env.utcOffsetHours}` })} />: <code>{c.HH}:{c.MM}:{c.SS}</code></div>
    </Box>
  );
}

/** modLocale -> sample translated phrases. */
export function LocalePreview({ env }: { env: PreviewEnv }) {
  const t = useT();
  const tr = env.translate;
  const rows: [string, string][] = [
    ['multiplayer.player.joined', javaFormat(tr('multiplayer.player.joined'), [env.sample.player])],
    ['discord_chat_mod.server.started', tr('discord_chat_mod.server.started')],
    ['discord_chat_mod.server.status.online_players', javaFormat(tr('discord_chat_mod.server.status.online_players'), [samplePlayers(env).length, env.sample.maxPlayers])],
    ['discord_chat_mod.discord.forwarded_guild_message', javaFormat(tr('discord_chat_mod.discord.forwarded_guild_message'), [env.sample.member, env.sample.guild])],
  ];
  return (
    <Box title={t('x.locale.title')}>
      <ul className="plain-list">{rows.map(([k, v]) => <li key={k}><code>{k}</code> → {v}</li>)}</ul>
    </Box>
  );
}

/** enableBotPresenceStatus -> the bot's custom status. */
export function PresencePreview({ env }: { env: PreviewEnv }) {
  const t = useT();
  const enabled = commonValue(useStore.getState().models.common, '', 'enableBotPresenceStatus') !== false;
  const online = javaFormat(env.translate('discord_chat_mod.server.status.online_players'), [samplePlayers(env).length, env.sample.maxPlayers]);
  return (
    <Box title={t('x.presence.title')}>
      <div className="dc-panel">
        <div className="dc-member">
          <span className="dc-avatar-fallback" aria-hidden="true">B</span>
          <div>
            <div><span className="dc-name">Bot</span> <span className="dc-bot">{t('dc.appTag')}</span></div>
            {enabled && <div className="dc-status">{online}</div>}
          </div>
        </div>
      </div>
    </Box>
  );
}

/** serverLogsPattern -> the log message in the logs channel. */
export function LogPatternPreview({ env }: { env: PreviewEnv }) {
  const t = useT();
  useStore((s) => s.models.common);
  const pattern = strVal('logsConfig', 'serverLogsPattern');
  const level = strVal('logsConfig', 'serverLogsToDiscordLoggingLevel');
  const res = previewServerLogs(pattern, level, sampleEvents(env.now), -env.now.getTimezoneOffset());
  const sender = { name: 'Bot', avatarUrl: null, bot: true };
  return (
    <Box title={t('x.logs.title')}>
      {res.message ? <div className="dc-panel"><DiscordMessage sender={sender} body={{ content: res.message, embeds: [] }} now={env.now} /></div> : <div className="muted">{t('x.logs.empty')}</div>}
      {res.unsupported.length > 0 && <div className="hint"><RichText text={t('x.logs.unsupported', { list: res.unsupported.join(', ') })} /></div>}
      {res.endsWithNewline && <div className="hint"><RichText text={t('x.logs.newline')} /></div>}
      {res.truncated && <div className="hint"><RichText text={t('x.logs.truncated')} /></div>}
      <div className="hint"><RichText text={t('x.logs.note')} /></div>
    </Box>
  );
}

/** Command log settings -> "would this command be logged?" */
export function CommandLogSimulator({ env }: { env: PreviewEnv }) {
  const t = useT();
  const model = useStore((s) => s.models.common);
  const get = useStyleGetter();
  const [command, setCommand] = useState('/gamemode creative');
  const [playerLevel, setPlayerLevel] = useState(2);
  const logs = (k: string) => commonValue(model, 'logsConfig', k);
  const d = commandLogDecision({
    enabled: logs('commandLogEnabled') === true,
    minLevel: Number(logs('commandLogMinPermissionLevel') ?? 2),
    ignored: Array.isArray(logs('commandLogIgnoredCommands')) ? (logs('commandLogIgnoredCommands') as string[]) : [],
    playerLevel,
    command,
  });
  const e2 = { ...env, sample: { ...env.sample, command: d.display } };
  const r = d.logged ? renderDiscord('discordCommandLogStyle', get, e2) : null;
  const sender = discordSenderFor('discordCommandLogStyle', get, e2).sender;
  return (
    <Box title={t('x.cmd.title')}>
      <div className="sim-row">
        <label className="sim-cmd"><span>{t('x.cmd.command')}</span>
          <input className="input input-mono" value={command} onChange={(e) => setCommand(e.target.value)} spellCheck={false} /></label>
        <div className="sim-cmd"><label htmlFor="cmdlog-level">{t('x.cmd.permLevel')}</label>
          <Select id="cmdlog-level" value={playerLevel} onChange={setPlayerLevel}
            options={[0, 1, 2, 3, 4].map((n) => ({ value: n, label: t(`level.${n}`) }))} /></div>
      </div>
      <div className={`sim-result ${d.logged ? 'is-allowed' : 'is-denied'}`} role="status">
        {t(`x.cmd.${d.reason}`, { cmd: d.root, level: Number(logs('commandLogMinPermissionLevel') ?? 2) })}
      </div>
      {r && r.kind === 'json' && r.render.ok && <div className="dc-panel"><DiscordMessage sender={sender} body={r.render.body} now={env.now} /></div>}
    </Box>
  );
}

/** Webhook avatar / name settings. */
export function AvatarPreview({ url, label }: { url: string; label: string }) {
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  return (
    <div className="avatar-prev">
      {url && brokenUrl !== url ? <img src={url} alt="" referrerPolicy="no-referrer" onError={() => setBrokenUrl(url)} /> : <span className="dc-img-missing avatar-missing" />}
      <code title={label}>{url || '—'}</code>
    </div>
  );
}

export function WebhookNamePreview({ env }: { env: PreviewEnv }) {
  const t = useT();
  const name = env.webhook.serverName;
  const shown = name.trim() === '' ? null : name.replace(/discord/gi, 'DC');
  const body = { content: env.translate('discord_chat_mod.server.started'), embeds: [] };
  const sender = { name: shown ?? t('x.webhook.ownName'), avatarUrl: env.webhook.serverAvatarUrl || null, bot: true };
  return (
    <Box title={t('x.webhook.title')}>
      <div className="dc-panel"><DiscordMessage sender={sender} body={body} now={env.now} /></div>
      {shown !== null && shown !== name && <div className="hint"><RichText text={t('x.webhook.dc')} /></div>}
      {shown === null && <div className="hint"><RichText text={t('x.webhook.blank')} /></div>}
    </Box>
  );
}

export function PlayerAvatarPreview({ env }: { env: PreviewEnv }) {
  const t = useT();
  const url = playerAvatarUrl(env);
  return (
    <Box title={t('x.avatar.title')}>
      <AvatarPreview url={url} label={url} />
      {/<uuid>|<texture>/.test(env.webhook.playerAvatarUrl) && <div className="hint"><RichText text={t('x.avatar.dynamic')} /></div>}
    </Box>
  );
}

/** Extra preview shown under a given parameter (by path), or null. */
export function ExtraFor({ path }: { path: string }) {
  const env = usePreviewEnv();
  if (!env) return null;
  switch (path) {
    case 'utcOffsetHours': return <TimePreview env={env} />;
    case 'modLocale': return <LocalePreview env={env} />;
    case 'enableBotPresenceStatus': return <PresencePreview env={env} />;
    case 'logsConfig.serverLogsPattern': return <LogPatternPreview env={env} />;
    case 'logsConfig.commandLogIgnoredCommands': return <CommandLogSimulator env={env} />;
    case 'webhookModeConfig.webhookServerName': return <WebhookNamePreview env={env} />;
    case 'webhookModeConfig.webhookServerAvatarUrl': return <AvatarPreview url={env.webhook.serverAvatarUrl} label="server" />;
    case 'webhookModeConfig.webhookPlayerAvatarUrl': return <PlayerAvatarPreview env={env} />;
    case 'webhookModeConfig.webhookPlayerDefaultAvatarUrl': return <AvatarPreview url={env.webhook.playerDefaultAvatarUrl} label="default" />;
    default: return null;
  }
}

export const HAS_EXTRA = new Set([
  'utcOffsetHours', 'modLocale', 'enableBotPresenceStatus', 'logsConfig.serverLogsPattern', 'logsConfig.commandLogIgnoredCommands',
  'webhookModeConfig.webhookServerName', 'webhookModeConfig.webhookServerAvatarUrl', 'webhookModeConfig.webhookPlayerAvatarUrl',
  'webhookModeConfig.webhookPlayerDefaultAvatarUrl',
]);
