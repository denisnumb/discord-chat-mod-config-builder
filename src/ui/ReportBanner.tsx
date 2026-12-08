import { useStore } from '../store';
import { issueText } from './IssueMessage';
import { useT } from './useT';

export function ReportBanner() {
  const t = useT();
  const report = useStore((s) => s.report);
  const dismiss = useStore((s) => s.dismissReport);
  if (!report) return null;

  const failed = report.file === null;
  const migrated = report.issues.filter((i) => i.code === 'toml.migrated' || i.code === 'toml.legacyDefault');
  const dropped = report.issues.filter((i) => i.code === 'toml.unknownKey');
  const other = report.issues.filter((i) => !migrated.includes(i) && !dropped.includes(i));

  const list = (items: typeof migrated, title: string) =>
    items.length > 0 && (
      <details open>
        <summary>{title} · {items.length}</summary>
        <ul>
          {items.map((i, n) => (
            <li key={n}>
              <code>{i.path}</code> — {issueText(t, i)}
            </li>
          ))}
        </ul>
      </details>
    );

  return (
    <div className={`banner ${failed ? 'banner-error' : 'banner-ok'}`} role={failed ? 'alert' : 'status'}>
      <div className="banner-head">
        <strong>{failed ? t('report.failed') : t('report.imported', { file: t(`file.${report.file}`) })}</strong>
        <button type="button" className="btn btn-small" onClick={dismiss}>{t('report.close')}</button>
      </div>
      {list(migrated, t('report.migrated'))}
      {list(dropped, t('report.dropped'))}
      {list(other, failed ? t('report.failed') : t('report.notes'))}
    </div>
  );
}
