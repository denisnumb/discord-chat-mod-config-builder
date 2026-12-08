import { useEffect, useId, useMemo, useState } from 'react';
import { effectiveValue, EVERYONE_KEY, evaluate, isEveryoneRole, permissionsInputOf } from '../../core';
import type { Guild, Issue, Role, Schema, Value } from '../../core';
import { useCommandSuggestions } from '../fields/CommandSuggestions';
import { TagControl } from '../fields/controls';
import { IssueMessage } from '../IssueMessage';
import { fieldDomId } from '../nav';
import { useT } from '../useT';
import type { TFn } from '../useT';
import { RichText } from '../RichText';

function Simulator({ guild, guildId }: { guild: Guild; guildId: string }) {
  const t = useT();
  const commandId = useId();
  const [picked, setPicked] = useState<string[]>([]);
  const [command, setCommand] = useState('');
  const suggestions = useCommandSuggestions(commandId, command, setCommand);
  const roles = guild.slash.roles.filter((r) => r.name.trim() !== '' && !isEveryoneRole(r.name, guildId));
  const hasEveryone = guild.slash.roles.some((r) => isEveryoneRole(r.name, guildId));

  const result = useMemo(() => {
    const name = command.trim().replace(/^\//, '').split(/\s+/)[0] ?? '';
    // priority = order in the roles list (top = highest)
    const member = roles.map((r) => r.name).filter((n) => picked.includes(n));
    return name === '' ? null : { name, ev: evaluate(permissionsInputOf(guild, guildId), member, name) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command, picked, guild.slash, guildId]);

  const source = (s: { kind: string; name?: string }) =>
    s.kind === 'everyone' ? t('sim.src.everyone') : t('sim.src.role', { name: s.name ?? '' });

  return (
    <div className="sim">
      <h4>{t('sim.title')}</h4>
      <p className="hint"><RichText text={t('sim.intro')} /></p>
      <div className="sim-roles" role="group" aria-label={t('sim.roles')}>
        <span className="chips-label">{t('sim.roles')}:</span>
        {roles.length === 0 && <span className="hint"><RichText text={t('sim.noRoles')} /></span>}
        {roles.map((r) => (
          <label key={r.name} className="sim-role">
            <input type="checkbox" checked={picked.includes(r.name)}
              onChange={(e) => setPicked((p) => (e.target.checked ? [...p, r.name] : p.filter((x) => x !== r.name)))} />
            {r.name}
          </label>
        ))}
        {hasEveryone && <span className="hint">+ @everyone</span>}
      </div>
      <label className="sim-cmd" htmlFor={commandId}>
        {t('sim.command')}
        <input id={commandId} className="input input-mono" value={command} placeholder="ban" spellCheck={false} autoComplete="off"
          {...suggestions.input} onKeyDown={suggestions.handleKey} onBlur={suggestions.hide}
          onChange={(e) => { setCommand(e.target.value); suggestions.show(); }} />
      </label>
      {suggestions.popup}
      {result && (
        <div className={`sim-result ${result.ev.allowed ? 'is-allowed' : 'is-denied'}`} role="status">
          <strong>{result.ev.allowed ? t('sim.result.allowed') : t('sim.result.denied')}</strong>
          {result.ev.undecided && <span> — {t('sim.undecided')}</span>}
          <ol>
            {result.ev.steps.map((s, i) => (
              <li key={i} className={s.considered ? '' : 'is-skipped'}>
                {source(s.source)}: {s.state === 'not-set' ? t('sim.rule.none') : `${s.state === 'allow' ? '✓' : '✗'} ${t(`sim.rule.${s.reason}`)}`}
                {!s.considered && <em> ({t('sim.skipped')})</em>}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

function RoleCard({ role, index, count, base, guildId, issues, onChange, onRemove, onMove, t, otherEveryone }: {
  role: Role;
  /** Another section already is the @everyone one: this one may not become a second. */
  otherEveryone: boolean;
  index: number;
  count: number;
  base: string;
  guildId: string;
  issues: Issue[];
  onChange: (r: Role) => void;
  onRemove: () => void;
  onMove: (delta: -1 | 1) => void;
  t: TFn;
}) {
  const path = `${base}.roles[${index}]`;
  const nameId = fieldDomId(`${path}.name`);
  const mine = issues.filter((i) => i.path === `${path}.name` || i.path === path);
  const everyone = isEveryoneRole(role.name, guildId);
  const [blocked, setBlocked] = useState(false);
  const rename = (name: string) => {
    // the mod would silently use only the first @everyone section - don't let the UI create a second one
    if (otherEveryone && isEveryoneRole(name.trim(), guildId)) { setBlocked(true); return; }
    setBlocked(false);
    onChange({ ...role, name });
  };
  const listProps = (key: 'allow' | 'deny') => ({
    def: { key, path: `guilds.slashCommandPermissions.ExampleRole.${key}`, type: 'string[]' as const, default: [] as string[], comment: null, kind: 'command-list' as const, emptyMeansDefault: false },
    id: fieldDomId(`${path}.${key}`),
    value: role[key] as Value,
    onChange: (v: Value | undefined) => onChange({ ...role, [key]: (v as string[] | undefined) ?? [] }),
    t,
    invalid: false,
  });
  return (
    <div className="role" id={`${nameId}-box`}>
      <div className="role-head">
        {everyone ? (
          // the @everyone section has a fixed name: show what it means instead of an input
          <div className="role-everyone-name" id={nameId} tabIndex={-1}>
            <span className="list-label">{t('perm.roleName')}</span>
            <strong>{t('perm.everyoneBadge')}</strong>
          </div>
        ) : (
          <label className="role-name">
            <span>{t('perm.roleName')}</span>
            <input id={nameId} className="input input-mono" value={role.name} spellCheck={false} autoComplete="off"
              aria-invalid={mine.some((i) => i.severity === 'error')} onChange={(e) => rename(e.target.value)} onBlur={() => setBlocked(false)} />
          </label>
        )}
        <div className="role-actions">
          {/* @everyone always has the lowest priority: it stays at the bottom and can't be moved */}
          {!everyone && <>
            <button type="button" className="btn btn-small" disabled={index === 0} onClick={() => onMove(-1)} aria-label={t('perm.moveUp')}>↑</button>
            <button type="button" className="btn btn-small" disabled={index >= count - 1} onClick={() => onMove(1)} aria-label={t('perm.moveDown')}>↓</button>
          </>}
          <button type="button" className="btn btn-small btn-danger" onClick={onRemove}>{t('perm.removeRole')}</button>
        </div>
      </div>
      {blocked && <div className="issue issue-warning" role="status"><RichText text={t('perm.everyoneExists')} /></div>}
      {mine.map((i, n) => <IssueMessage key={n} issue={i} />)}
      <div className="role-lists">
        <div>
          <div className="list-label">✓ {t('perm.allow')}</div>
          <TagControl {...listProps('allow')} />
          {issues.filter((i) => i.path === `${path}.allow`).map((i, n) => <IssueMessage key={n} issue={i} />)}
        </div>
        <div>
          <div className="list-label">✗ {t('perm.deny')}</div>
          <TagControl {...listProps('deny')} />
          {issues.filter((i) => i.path === `${path}.deny`).map((i, n) => <IssueMessage key={n} issue={i} />)}
        </div>
      </div>
    </div>
  );
}

export function PermissionsEditor({ schema, guild, base, issues, onUpdate }: {
  schema: Schema;
  guild: Guild;
  base: string;
  issues: Issue[];
  onUpdate: (fn: (g: Guild) => Guild) => void;
}) {
  const t = useT();
  const gs = schema.guild!;
  const slashBase = `${base}.slashCommandPermissions`;
  const guildId = String(effectiveValue(gs.params.find((p) => p.key === 'guildId')!, guild.params.guildId));
  const roles = guild.slash.roles;
  const everyoneIndex = roles.findIndex((r) => isEveryoneRole(r.name, guildId));

  // @everyone sections go last (the mod checks them after all roles anyway)
  const sortRoles = (list: Role[]) => [...list.filter((r) => !isEveryoneRole(r.name, guildId)), ...list.filter((r) => isEveryoneRole(r.name, guildId))];
  const setRoles = (next: Role[]) => onUpdate((g) => ({ ...g, slash: { ...g.slash, roles: sortRoles(next) } }));
  const movable = roles.filter((r) => !isEveryoneRole(r.name, guildId)).length;
  useEffect(() => {
    const sorted = sortRoles(roles);
    if (sorted.some((r, i) => r !== roles[i])) onUpdate((g) => ({ ...g, slash: { ...g.slash, roles: sortRoles(g.slash.roles) } }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roles.length, guildId]);
  const setRole = (i: number, r: Role) => setRoles(roles.map((x, j) => (j === i ? r : x)));
  const moveRole = (i: number, d: -1 | 1) => {
    const next = [...roles];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    setRoles(next);
  };

  return (
    <div className="perm">
      <p className="note"><RichText text={t('perm.intro')} /></p>
      <p className="hint"><RichText text={t('perm.rolesHint')} /></p>
      {roles.length === 0 && <p className="hint"><RichText text={t('perm.noRoles')} /></p>}
      {roles.map((r, i) => (
        <RoleCard key={i} role={r} index={i} count={movable} base={slashBase} guildId={guildId} issues={issues} t={t}
          otherEveryone={everyoneIndex !== -1 && everyoneIndex !== i}
          onChange={(nr) => setRole(i, nr)} onRemove={() => setRoles(roles.filter((_, j) => j !== i))} onMove={(d) => moveRole(i, d)} />
      ))}
      <div className="row-actions">
        <button type="button" className="btn" onClick={() => setRoles([...roles, { name: '', allow: [], deny: [] }])}>＋ {t('perm.addRole')}</button>
        <button type="button" className="btn" disabled={everyoneIndex !== -1} title={everyoneIndex !== -1 ? t('perm.everyoneExists') : undefined}
          onClick={() => setRoles([...roles, { name: EVERYONE_KEY, allow: [], deny: [] }])}>＋ {t('perm.addEveryone')}</button>
      </div>

      <Simulator guild={guild} guildId={guildId} />
    </div>
  );
}
