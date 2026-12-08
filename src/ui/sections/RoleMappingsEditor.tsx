import type { Guild, Issue } from '../../core';
import { useStore } from '../../store';
import { IssueMessage } from '../IssueMessage';
import { fieldDomId } from '../nav';
import { useT } from '../useT';

type Mappings = Guild['roleSyncMapping'];

export function RoleMappingsEditor({ guild, path, issues }: { guild: Guild; path: string; issues: Issue[] }) {
  const t = useT();
  const updateGuild = useStore((s) => s.updateGuild);
  const update = (change: (rows: Mappings) => Mappings) =>
    updateGuild(guild.uid, (g) => ({ ...g, roleSyncMapping: change(g.roleSyncMapping) }));
  const set = (index: number, column: 'key' | 'value', value: string) =>
    update((rows) => rows.map((row, i) => i === index ? { ...row, [column]: value } : row));

  return (
    <section className="field role-mappings" id={fieldDomId(path) + '-box'}>
      <h4>{t('map.roleSyncMapping')}</h4>
      <p className="hint">{t('map.roleSyncMapping.desc')}</p>
      {guild.roleSyncMapping.map((row, index) => {
        const rowPath = `${path}[${index}]`;
        const id = fieldDomId(rowPath);
        const problems = issues.filter((issue) => issue.path === rowPath);
        return (
          <div className="role role-mapping" id={id + '-box'} key={index}>
            <div className="role-mapping-fields">
              <label>{t('perm.roleName')}
                <input className="input" id={id} value={row.key} onChange={(e) => set(index, 'key', e.target.value)}
                  aria-invalid={problems.some((issue) => issue.code.startsWith('role.'))} />
              </label>
              <span className="role-mapping-arrow" aria-hidden="true">↔</span>
              <label>{t('map.group')}
                <input className="input" value={row.value} onChange={(e) => set(index, 'value', e.target.value)}
                  aria-invalid={problems.some((issue) => issue.code === 'map.group')} />
              </label>
              <button type="button" className="btn btn-danger btn-small" onClick={() => update((rows) => rows.filter((_, i) => i !== index))}>
                {t('perm.removeRole')}
              </button>
            </div>
            {problems.map((issue) => <IssueMessage key={issue.code} issue={issue} />)}
          </div>
        );
      })}
      <button type="button" className="btn btn-small" onClick={() => update((rows) => [...rows, { key: '', value: '' }])}>
        {t('map.add')}
      </button>
    </section>
  );
}
