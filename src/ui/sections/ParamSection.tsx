import type { ConfigFile, Issue, Schema } from '../../core';
import { useStore } from '../../store';
import { Field } from '../fields/Field';
import type { NavItem } from '../nav';
import { useT } from '../useT';
import { GroupBox, groupOf } from './StyleGroups';
import { ParamGroupBox, paramGroupOf } from './ParamGroups';
import { TabGroupBox } from './TabGroups';
import { tabGroupOf } from './groups';
import { COLLAPSIBLE_KINDS } from '../../store';
import { RichText } from '../RichText';

export function ParamSection({ file, schema, item, issues }: { file: ConfigFile; schema: Schema; item: NavItem; issues: Issue[] }) {
  const t = useT();
  const model = useStore((s) => s.models[file]);
  const setValue = useStore((s) => s.setValue);
  const setAllStylesOpen = useStore((s) => s.setAllStylesOpen);
  const table = item.table === '' ? schema.root : schema.sections.find((s) => s.id === item.table)!;
  const values = model.values[table.id] ?? {};
  const isStyle = item.id === 'minecraft' || item.id === 'discord';

  return (
    <div className="fields">
      {isStyle && <p className="note"><RichText text={t(item.id === 'minecraft' ? 'styles.noteMinecraft' : 'styles.note')} /></p>}
      {isStyle && (
        <div className="row-actions">
          <button type="button" className="btn btn-small" onClick={() => setAllStylesOpen(true)}>{t('field.expandAll')}</button>
          <button type="button" className="btn btn-small" onClick={() => setAllStylesOpen(false)}>{t('field.collapseAll')}</button>
        </div>
      )}
      {table.params.map((def) => {
        const tabs = isStyle ? tabGroupOf(def.key) : undefined;
        if (tabs && tabs.keys[0] !== def.key) return null; // shown as a tab of the group
        if (tabs) {
          return <TabGroupBox key={tabs.id} group={tabs} table={table} values={values} issues={issues}
            onChange={(key, v) => setValue(file, table.id, key, v)} />;
        }
        const group = isStyle ? groupOf(def.key) : undefined;
        if (group && group.keys[0] !== def.key) return null; // rendered inside the group's box
        if (group) {
          return (
            <GroupBox key={group.id} group={group}>
              {group.keys.map((k) => {
                const d = table.params.find((p) => p.key === k)!;
                return <Field key={d.path} def={d} value={values[d.key]} issues={issues} hidePreview
                  onChange={(v) => setValue(file, table.id, d.key, v)} />;
              })}
            </GroupBox>
          );
        }
        const pgroup = paramGroupOf(table.id, def.key);
        if (pgroup && pgroup.keys[0] !== def.key) return null; // rendered inside the group's box
        if (pgroup) {
          return (
            <ParamGroupBox key={pgroup.id} group={pgroup}>
              {pgroup.keys.map((k) => table.params.find((p) => p.key === k)).filter((d) => d !== undefined).map((d) => (
                <Field key={d.path} def={d} value={values[d.key]} issues={issues} onChange={(v) => setValue(file, table.id, d.key, v)} />
              ))}
            </ParamGroupBox>
          );
        }
        return <Field key={def.path} def={def} value={values[def.key]} issues={issues} collapsible={isStyle && COLLAPSIBLE_KINDS.includes(def.kind)}
          onChange={(v) => setValue(file, table.id, def.key, v)} />;
      })}
    </div>
  );
}
