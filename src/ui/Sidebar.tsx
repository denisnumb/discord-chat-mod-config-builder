import type { ConfigFile, Issue } from '../core';
import { useStore } from '../store';
import { navFor, sectionOfPath } from './nav';
import { SamplePanel } from './sections/SamplePanel';
import { useT } from './useT';

/** Left column: sections, then (for the common file) the preview sample data. */
export function Sidebar({ file, issues, showSample = true }: { file: ConfigFile; issues: Issue[]; showSample?: boolean }) {
  const t = useT();
  const section = useStore((s) => s.section);
  const setSection = useStore((s) => s.setSection);
  const setFile = useStore((s) => s.setFile);
  const items = navFor(file);

  return (
    <aside className="sidebar">
      <div className="file-tabs sidebar-file-tabs" role="tablist" aria-label={t('header.file')}>
        {(['common', 'client'] as ConfigFile[]).map((f) => (
          <button key={f} role="tab" type="button" aria-selected={file === f} className={`file-tab${file === f ? ' is-active' : ''}`}
            title={`discord_chat_mod-${f}.toml`} aria-label={t(`file.${f}`)} onClick={() => setFile(f)}>
            {t(`file.${f}.short`)}
          </button>
        ))}
      </div>
      <nav className="nav" aria-label={t('nav.sections')}>
        <div className="sidebar-heading" aria-hidden="true">{t('nav.sections')}</div>
        {items.map((it) => {
          const mine = issues.filter((i) => sectionOfPath(file, i.path) === it.id);
          const errors = mine.filter((i) => i.severity === 'error').length;
          const warnings = mine.filter((i) => i.severity === 'warning').length;
          return (
            <button key={it.id} type="button" className={`nav-item${section === it.id ? ' is-active' : ''}`}
              aria-current={section === it.id ? 'page' : undefined} onClick={() => setSection(it.id)}>
              <span>{t(`section.${it.id}`)}</span>
              {errors > 0 && <span className="badge badge-error">{errors}</span>}
              {errors === 0 && warnings > 0 && <span className="badge badge-warning">{warnings}</span>}
            </button>
          );
        })}
      </nav>
      {showSample && file === 'common' && <SamplePanel />}
    </aside>
  );
}
