import type { Issue } from '../core';
import { RichText } from './RichText';
import { useT } from './useT';

export function issueText(t: ReturnType<typeof useT>, issue: Issue): string {
  const vars: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(issue.params ?? {})) vars[k] = v;
  return t(`issue.${issue.code}`, vars);
}

export function IssueMessage({ issue }: { issue: Issue }) {
  const t = useT();
  return (
    <div className={`issue issue-${issue.severity}`} role={issue.severity === 'error' ? 'alert' : undefined}>
      <span className="issue-icon" aria-hidden="true">{issue.severity === 'error' ? '⛔' : issue.severity === 'warning' ? '⚠️' : 'ℹ️'}</span>
      <span><RichText text={issueText(t, issue)} /></span>
    </div>
  );
}
