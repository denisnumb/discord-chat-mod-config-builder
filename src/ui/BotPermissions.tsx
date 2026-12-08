import type { ConfigModel } from '../core';
import { useT } from './useT';

const CHANNEL_PERMISSIONS = ['VIEW_CHANNEL', 'MESSAGE_SEND', 'MESSAGE_SEND_IN_THREADS', 'MESSAGE_EMBED_LINKS', 'MESSAGE_ATTACH_FILES', 'PIN_MESSAGES', 'MESSAGE_HISTORY'];
const PERMISSION_REASONS: Record<string, string> = {
  MANAGE_WEBHOOKS: 'rights.webhook',
  MANAGE_ROLES: 'rights.roles',
  NICKNAME_MANAGE: 'rights.nick',
};

function Permissions({ names }: { names: string[] }) {
  const t = useT();
  return (
    <div className="chips">
      {names.map((name) => {
        const reason = t(PERMISSION_REASONS[name] ?? `rights.${name}`);
        return <code className="chip permission-chip" key={name} title={reason} tabIndex={0} aria-label={`${name}. ${reason}`}>{name}</code>;
      })}
    </div>
  );
}

export function BotPermissions({ model }: { model: ConfigModel }) {
  const t = useT();
  const linking = model.values.accountLinking?.enabled === true;
  const groups = String(model.values['']?.permissionsProvider ?? 'auto').trim().toLowerCase() !== 'none';
  const webhook = model.values.webhookModeConfig?.enableWebhookMode === true;
  return (
    <section className="export-rights">
      <h3>{t('rights.title')}</h3>
      <p className="hint">{t('rights.hint')}</p>
      <Permissions names={webhook ? [...CHANNEL_PERMISSIONS, 'MANAGE_WEBHOOKS'] : CHANNEL_PERMISSIONS} />
      {linking && model.guilds.map((guild, i) => {
        const roles = String(guild.linking.linkedRole ?? '').trim() !== '' || groups && guild.roleSyncMapping.some(r => r.key.trim() && r.value.trim());
        const names: string[] = [];
        if (roles) names.push('MANAGE_ROLES');
        if (guild.linking.nicknameSync === true) names.push('NICKNAME_MANAGE');
        if (!names.length) return null;
        const id = String(guild.params.guildId ?? '').trim();
        return (
          <div className="export-rights-guild" key={guild.uid}>
            <strong>{t('guilds.title', { n: i + 1 })}</strong>
            {id && <code className="muted-code">({id})</code>}
            <Permissions names={names} />
          </div>
        );
      })}
    </section>
  );
}
