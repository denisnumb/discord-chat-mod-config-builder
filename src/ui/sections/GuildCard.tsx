import { useEffect, useState } from 'react';
import { effectiveValue } from '../../core';
import type { Guild, Issue, Schema } from '../../core';
import { useStore } from '../../store';
import { Field } from '../fields/Field';
import { useT } from '../useT';
import { RoleMappingsEditor } from './RoleMappingsEditor';
import { ChannelsEditor, ModChannelsEditor } from './ChannelsEditor';
import { PermissionsEditor } from './PermissionsEditor';

function Collapsible({ title, base, children }: { title: string; base: string; children: React.ReactNode }) {
  const focusPath = useStore((s) => s.focusPath);
  const [open, setOpen] = useState(false);
  // an issue chosen in the issues panel may live inside a collapsed block
  useEffect(() => {
    if (focusPath && (focusPath === base || focusPath.startsWith(`${base}.`) || focusPath.startsWith(`${base}[`))) setOpen(true);
  }, [focusPath, base]);
  return (
    <div className="collapsible">
      <h4>
        <button type="button" className="collapsible-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <span aria-hidden="true">{open ? '▾' : '▸'}</span> {title}
        </button>
      </h4>
      {open && children}
    </div>
  );
}

export function GuildCard({ schema, guild, index, issues }: { schema: Schema; guild: Guild; index: number; issues: Issue[] }) {
  const t = useT();
  const { updateGuild, setGuildParam, removeGuild, duplicateGuild, focusPath } = useStore();
  const [open, setOpen] = useState(true);
  const base = `guilds[${index}]`;
  const gs = schema.guild!;
  const mine = issues.filter((i) => i.path.startsWith(`${base}.`));
  const errors = mine.filter((i) => i.severity === 'error').length;
  const warnings = mine.filter((i) => i.severity === 'warning').length;
  const guildId = String(effectiveValue(gs.params.find((p) => p.key === 'guildId')!, guild.params.guildId));

  // an issue chosen in the issues panel may live inside a collapsed card
  useEffect(() => {
    if (focusPath && focusPath.startsWith(`${base}.`)) setOpen(true);
  }, [focusPath, base]);

  return (
    <section className="card guild" aria-label={t('guilds.title', { n: index + 1 })}>
      <header className="card-head">
        <button type="button" className="card-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <span aria-hidden="true">{open ? '▾' : '▸'}</span>
          <h3>{t('guilds.title', { n: index + 1 })}</h3>
          <code className="muted-code">{guildId === '' ? t('guilds.noId') : guildId}</code>
          {errors > 0 && <span className="badge badge-error">{errors}</span>}
          {errors === 0 && warnings > 0 && <span className="badge badge-warning">{warnings}</span>}
        </button>
        <div className="role-actions">
          <button type="button" className="btn btn-small" title={t('guilds.duplicateHint')} onClick={() => duplicateGuild(guild.uid)}>{t('guilds.duplicate')}</button>
          <button type="button" className="btn btn-danger btn-small" onClick={() => removeGuild(guild.uid)}>{t('guilds.remove')}</button>
        </div>
      </header>
      {open && (
        <div className="guild-body">
          <h4>{t('guilds.basics')}</h4>
          {gs.params.map((def) => (
            <Field key={def.key} def={def} path={`${base}.${def.key}`} value={guild.params[def.key]} issues={issues}
              onChange={(v) => setGuildParam(guild.uid, def.key, v)} />
          ))}
          <Collapsible title={t('section.accountLinking')} base={base + '.accountLinking'}>
            {gs.linking.params.map((def) => <Field key={def.key} def={def} path={base + '.accountLinking.' + def.key}
              value={guild.linking[def.key]} issues={issues} onChange={(v) => updateGuild(guild.uid, (g) => ({ ...g, linking: { ...g.linking, [def.key]: v } }))} />)}
            <RoleMappingsEditor issues={issues} guild={guild} path={base + '.accountLinking.roleSyncMapping'} />
          </Collapsible>
          <Collapsible title={t('map.modChannels')} base={base + '.modChannels'}>
            <ModChannelsEditor guild={guild} path={base + '.modChannels'} issues={issues}
              onChange={(modChannels) => updateGuild(guild.uid, (g) => ({ ...g, modChannels: modChannels(g.modChannels) }))} />
          </Collapsible>
          <Collapsible title={t('channels.title')} base={`${base}.channelOverrides`}>
          <ChannelsEditor schema={schema} guild={guild} base={base} issues={issues}
            onChange={(key, v) =>
              updateGuild(guild.uid, (g) => {
                const overrides = { ...g.overrides };
                if (v === undefined) delete overrides[key];
                else overrides[key] = v;
                return { ...g, overrides };
              })} />
          </Collapsible>
          <Collapsible title={t('perm.title')} base={`${base}.slashCommandPermissions`}>
          <PermissionsEditor schema={schema} guild={guild} base={base} issues={issues} onUpdate={(fn) => updateGuild(guild.uid, fn)} />
          </Collapsible>
        </div>
      )}
    </section>
  );
}
