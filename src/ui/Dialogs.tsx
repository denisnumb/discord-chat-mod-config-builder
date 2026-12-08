import { useEffect, useMemo, useRef, useState } from 'react';
import { effectiveValue, exportToml, getSchema, hasErrors } from '../core';
import type { ConfigFile, Issue } from '../core';
import { useStore } from '../store';
import { useT } from './useT';
import { RichText } from './RichText';
import { IssueLink } from './IssuesPanel';
import { jumpTo } from './nav';
import { Switch } from './fields/controls';
import { BotPermissions } from './BotPermissions';
import { confirmDialog } from './ConfirmDialog';

function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="modal" onClose={onClose} onClick={(e) => e.target === ref.current && onClose()} aria-label={title}>
      {open && (
        <div className="modal-body">
          <h2>{title}</h2>
          {children}
        </div>
      )}
    </dialog>
  );
}

/**
 * Copies text to the clipboard. navigator.clipboard exists only on HTTPS / localhost; on plain http (e.g. the dev server
 * opened by IP over a LAN or VPN) the old execCommand("copy") on a hidden textarea still works.
 */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fall back below */ }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}

export function ImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const importText = useStore((s) => s.importText);
  const [text, setText] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const run = (src: string) => {
    importText(src);
    setText('');
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title={t('import.title')}>
      <input ref={fileRef} type="file" accept=".toml,text/plain" hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) run(await f.text());
        }} />
      <button type="button" className="btn btn-primary" onClick={() => fileRef.current?.click()}>{t('import.choose')}</button>
      <p className="hint"><RichText text={t('import.paste')} /></p>
      <textarea className="input input-mono" rows={10} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
      <p className="hint"><RichText text={t('import.drop')} /></p>
      <div className="modal-actions">
        <button type="button" className="btn" onClick={onClose}>{t('import.cancel')}</button>
        <button type="button" className="btn btn-primary" disabled={text.trim() === ''} onClick={() => run(text)}>{t('import.run')}</button>
      </div>
    </Modal>
  );
}

export function ExportDialog({ open, onClose, file, issues }: { open: boolean; onClose: () => void; file: ConfigFile; issues: Issue[] }) {
  const t = useT();
  const model = useStore((s) => s.models[file]);
  const options = useStore((s) => s.exportOptions);
  const setOptions = useStore((s) => s.setExportOptions);
  const [copied, setCopied] = useState(false);

  const schema = getSchema(file);
  // line endings are always LF: the mod reads both, the choice only confused people
  const output = useMemo(() => (open ? exportToml(schema, model, { ...options, eol: 'lf' }) : ''), [open, schema, model, options]);
  const warnings = issues.filter((i) => i.severity === 'warning');
  /** Warnings don't block, but saving with them is confirmed once per action. */
  const confirmWarnings = async () => warnings.length === 0
    || confirmDialog(t('export.confirmWarnings', { count: warnings.length }), { confirmLabel: t('export.saveAnyway') });
  const errors = issues.filter((i) => i.severity === 'error');
  const exportIssues = [...errors, ...warnings];
  const blocked = hasErrors(issues);
  const tokenDef = schema.root.params.find((param) => param.key === 'discordBotToken');
  const token = tokenDef ? String(effectiveValue(tokenDef, model.values['']?.discordBotToken)) : '';

  const download = () => {
    const blob = new Blob([output], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `discord_chat_mod-${file}.toml`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <Modal open={open} onClose={onClose} title={`${t('export.title')} — discord_chat_mod-${file}.toml`}>
      <div className="options">
        <Switch checked={options.comments} onChange={(v) => setOptions({ comments: v })} label={t('export.comments')} />
        <Switch checked={options.omitDefaults} onChange={(v) => setOptions({ omitDefaults: v })} label={t('export.omitDefaults')} />
      </div>
      {file === 'common' && <BotPermissions model={model} />}
      {exportIssues.length > 0 && (
        <details className="export-issues">
          <summary className={`issue issue-${blocked ? 'error' : 'warning'}`}>
            {blocked ? `⛔ ${t('export.blocked', { count: errors.length })}` : `⚠️ ${t('export.warnings', { count: warnings.length })}`}
          </summary>
          <ul className="export-issues-list">
            {exportIssues.map((issue, index) => (
              <li key={index}><IssueLink issue={issue} onClick={() => {
                onClose();
                jumpTo(file, issue.path);
              }} /></li>
            ))}
          </ul>
        </details>
      )}
      {!blocked && token.trim() !== '' && <p className="issue issue-warning">⚠️ {t('export.tokenNote')}</p>}
      <textarea className="input input-mono export-preview" readOnly rows={14} value={output} spellCheck={false} />
      <div className="modal-actions">
        <button type="button" className="btn" onClick={onClose}>{t('export.close')}</button>
        <button type="button" className="btn" disabled={blocked}
          onClick={async () => {
            if (!(await confirmWarnings())) return;
            if (!(await copyText(output))) return;
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}>
          {copied ? `✓ ${t('export.copied')}` : t('export.copy')}
        </button>
        <button type="button" className="btn btn-primary" disabled={blocked} onClick={async () => { if (await confirmWarnings()) download(); }}>{t('export.download')}</button>
      </div>
    </Modal>
  );
}
