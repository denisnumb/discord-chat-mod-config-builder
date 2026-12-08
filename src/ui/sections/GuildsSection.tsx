import type { Issue, Schema } from '../../core';
import { useStore } from '../../store';
import { useT } from '../useT';
import { GuildCard } from './GuildCard';
import { RichText } from '../RichText';

export function GuildsSection({ schema, issues }: { schema: Schema; issues: Issue[] }) {
  const t = useT();
  const guilds = useStore((s) => s.models.common.guilds);
  const addGuild = useStore((s) => s.addGuild);

  return (
    <div className="fields">
      {guilds.length === 0 && <p className="note"><RichText text={t('guilds.none')} /></p>}
      {guilds.map((g, i) => <GuildCard key={g.uid} schema={schema} guild={g} index={i} issues={issues} />)}
      <button type="button" className="btn btn-primary" onClick={addGuild}>＋ {t('guilds.add')}</button>
    </div>
  );
}
