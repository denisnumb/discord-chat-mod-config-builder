import type { ConfigFile, Issue, Severity } from '../core';
import { issueText } from './IssueMessage';
import { jumpTo } from './nav';
import { useT } from './useT';

const ORDER: Severity[] = ['error', 'warning', 'info'];
const ICON: Record<Severity, string> = { error: '⛔', warning: '⚠️', info: 'ℹ️' };

export function IssueLink({ issue, onClick }: { issue: Issue; onClick: () => void }) {
  const t = useT();
  return (
    <button type="button" className={`issue-link issue-${issue.severity}`} title={t('issues.goto')} onClick={onClick}>
      <code>{issue.path}</code>
      <span>{issueText(t, issue)}</span>
    </button>
  );
}

export function IssuesPanel({ file, issues }: { file: ConfigFile; issues: Issue[] }) {
  const t = useT();

  const go = (path: string) => jumpTo(file, path);

  return (
    <aside className="issues" aria-label={t('issues.title')}>
      <h2>{t('issues.title')}</h2>
      {issues.length === 0 && <p className="hint">✓ {t('issues.none')}</p>}
      {ORDER.map((sev) => {
        const list = issues.filter((i) => i.severity === sev);
        if (list.length === 0) return null;
        return (
          <div key={sev} className="issues-group">
            <h3>{ICON[sev]} {t(sev === 'error' ? 'issues.errors' : sev === 'warning' ? 'issues.warnings' : 'issues.info')} · {list.length}</h3>
            <ul>
              {list.map((i, n) => (
                <li key={n}>
                  <IssueLink issue={i} onClick={() => go(i.path)} />
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </aside>
  );
}
