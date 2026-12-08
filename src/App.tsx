import { useEffect, useMemo, useState } from 'react';
import { getSchema, validateModel } from './core';
import { useStore } from './store';
import { ExportDialog, ImportDialog } from './ui/Dialogs';
import { Header } from './ui/Header';
import { IssuesPanel } from './ui/IssuesPanel';
import { fieldDomId, navFor, restoreFromHistory } from './ui/nav';
import { ReportBanner } from './ui/ReportBanner';
import { Sidebar } from './ui/Sidebar';
import { Landing } from './ui/Landing';
import { useMediaQuery } from './ui/useMediaQuery';
import { SamplePanel } from './ui/sections/SamplePanel';
import { Footer } from './ui/Footer';
import { ConfirmHost } from './ui/ConfirmDialog';
import { QuickSetup } from './ui/quick/QuickSetup';
import { GuildsSection } from './ui/sections/GuildsSection';
import { ParamSection } from './ui/sections/ParamSection';
import { useT } from './ui/useT';
import { RichText } from './ui/RichText';

/** Blinks the outline of the field the user was sent to (restarts if it is already blinking). */
function flash(el: HTMLElement) {
  el.classList.remove('is-flash');
  void el.offsetWidth; // restart the animation
  el.classList.add('is-flash');
  el.addEventListener('animationend', () => el.classList.remove('is-flash'), { once: true });
}

export function App() {
  const t = useT();
  const { file, section, models, theme, lang, focusPath, setFocusPath, mode } = useStore();
  const importText = useStore((s) => s.importText);
  // wide screens: the preview data gets its own column next to the sections
  const wide = useMediaQuery('(min-width: 2040px)');
  const sampleAside = wide && file === 'common';
  const [importOpen, setImportOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [dragging, setDragging] = useState(false);

  const schema = getSchema(file);
  const model = models[file];
  const issues = useMemo(() => validateModel(schema, model), [schema, model]);
  const errors = issues.filter((i) => i.severity === 'error').length;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = lang;
    document.title = t('app.title');
  }, [theme, lang, t]);

  // the quick setup only edits the common file
  const setFile = useStore((s) => s.setFile);
  useEffect(() => {
    if (mode === 'quick' && file !== 'common') setFile('common');
  }, [mode, file, setFile]);

  // jump to a field chosen in the issues panel
  useEffect(() => {
    if (!focusPath) return;
    let raf = 0;
    let tries = 0;
    // a field inside a collapsed box or an inactive tab appears a frame or two later
    const go = () => {
      const id = fieldDomId(focusPath);
      const input = document.getElementById(id);
      const found = document.getElementById(`${id}-box`) ?? input?.closest<HTMLElement>('.field, .card');
      if (!found && tries++ < 10) { raf = requestAnimationFrame(go); return; }
      // a tab's field has no card of its own: highlight the whole tab group
      const box = found?.classList.contains('field-embedded') ? found.closest<HTMLElement>('.tab-group') ?? found : found;
      box?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      input?.focus({ preventScroll: true });
      if (box) flash(box);
      setFocusPath(null);
    };
    raf = requestAnimationFrame(go);
    return () => cancelAnimationFrame(raf);
  }, [focusPath, section, setFocusPath]);

  // Back/Forward after jumping to a parameter
  useEffect(() => {
    const onPop = (e: PopStateEvent) => restoreFromHistory(e.state);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // drop a .toml file anywhere on the page
  useEffect(() => {
    const over = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) {
        e.preventDefault();
        setDragging(true);
      }
    };
    const leave = (e: DragEvent) => {
      if (e.relatedTarget === null) setDragging(false);
    };
    const drop = async (e: DragEvent) => {
      const f = e.dataTransfer?.files?.[0];
      if (!f) return;
      e.preventDefault();
      setDragging(false);
      importText(await f.text());
    };
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, [importText]);

  const item = navFor(file).find((i) => i.id === section) ?? navFor(file)[0];

  return (
    <div className="app">
      <Header onImport={() => setImportOpen(true)} onExport={() => setExportOpen(true)} errors={errors} />
      <ReportBanner />
      {mode === null && <Landing onImport={() => setImportOpen(true)} />}
      {mode === 'quick' && <QuickSetup issues={issues} onExport={() => setExportOpen(true)} />}
      {mode === 'full' && (
      <div className={`layout${sampleAside ? ' has-sample' : ''}`}>
        {sampleAside && <aside className="sample-aside"><SamplePanel /></aside>}
        <Sidebar file={file} issues={issues} showSample={!sampleAside} />
        <div className="workspace">
        <main className="content" id="main">
          <h2 className="section-title">{t(`section.${item.id}`)}</h2>
          <p className="section-desc"><RichText text={t(`section.${item.id}.desc`)} /></p>
          {item.kind === 'guilds' ? (
            <GuildsSection schema={schema} issues={issues} />
          ) : (
            <ParamSection key={`${file}-${item.id}`} file={file} schema={schema} item={item} issues={issues} />
          )}
        </main>
        <IssuesPanel file={file} issues={issues} />
        </div>
      </div>
      )}
      <Footer />
      <ConfirmHost />
      <ImportDialog open={importOpen} onClose={() => setImportOpen(false)} />
      <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} file={file} issues={issues} />
      {dragging && <div className="dropzone" aria-hidden="true">{t('import.drop')}</div>}
    </div>
  );
}
