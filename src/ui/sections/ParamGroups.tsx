import type { ReactNode } from 'react';
import { useT } from '../useT';
import { RichText } from '../RichText';

/**
 * Parameters of an ordinary section shown together in one box (they configure the same feature).
 * Title: ui key `pgroup.<id>`, description: `pgroup.<id>.desc`. The first key is the group's place in the page order.
 * Unlike STYLE_GROUPS (StyleGroups.tsx) there is no shared preview: every field keeps its own.
 */
export interface ParamGroup {
  id: string;
  /** Schema table id ('' = root). */
  table: string;
  keys: string[];
}

export const PARAM_GROUPS: ParamGroup[] = [
  { id: 'logErrors', table: 'logsConfig', keys: ['logDiscordErrorsToServerChat', 'discordErrorsChatPlayerSelector'] },
  { id: 'logServer', table: 'logsConfig', keys: ['serverLogsToDiscordEnabled', 'serverLogsToDiscordLoggingLevel', 'serverLogsPattern'] },
  { id: 'logCommands', table: 'logsConfig', keys: ['commandLogEnabled', 'commandLogMinPermissionLevel', 'commandLogIgnoredCommands'] },
];

export const paramGroupOf = (table: string, key: string) => PARAM_GROUPS.find((g) => g.table === table && g.keys.includes(key));

export function ParamGroupBox({ group, children }: { group: ParamGroup; children: ReactNode }) {
  const t = useT();
  return (
    <section className="card param-group" aria-label={t(`pgroup.${group.id}`)}>
      <h3 className="param-group-title">{t(`pgroup.${group.id}`)}</h3>
      <p className="note"><RichText text={t(`pgroup.${group.id}.desc`)} /></p>
      {children}
    </section>
  );
}
