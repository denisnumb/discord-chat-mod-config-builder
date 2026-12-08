import { useStore } from '../store';
import { useT } from './useT';

/** Start screen: quick setup (3 required fields + simple options) or the full editor. */
export function Landing({ onImport }: { onImport: () => void }) {
  const t = useT();
  const setMode = useStore((s) => s.setMode);
  return (
    <main className="landing" id="main">
      <h1 className="landing-title">{t('landing.title')}</h1>
      <p className="landing-sub">{t('landing.sub')}</p>
      <a className="landing-guide" href="https://github.com/denisnumb/discord-chat-mod/wiki/Quick-Start" target="_blank" rel="noreferrer noopener">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 5v16M8 7h7" /></svg>
        {t('landing.guide')} ↗
      </a>
      <div className="landing-cards">
        <button type="button" className="mode-card" onClick={() => setMode('quick')}>
          <span className="pill">{t('landing.recommended')}</span>
          <h2>{t('mode.quick')}</h2>
          <p>{t('landing.quick.desc')}</p>
          <ul>
            <li>{t('landing.quick.p1')}</li>
            <li>{t('landing.quick.p2')}</li>
            <li>{t('landing.quick.p3')}</li>
          </ul>
          <span className="mode-card-cta">{t('landing.quick.cta')} →</span>
        </button>
        <button type="button" className="mode-card" onClick={() => setMode('full')}>
          <h2>{t('mode.full')}</h2>
          <p>{t('landing.full.desc')}</p>
          <ul>
            <li>{t('landing.full.p1')}</li>
            <li>{t('landing.full.p2')}</li>
            <li>{t('landing.full.p3')}</li>
          </ul>
          <span className="mode-card-cta">{t('landing.full.cta')} →</span>
        </button>
      </div>
      <div className="landing-import">
        <span>{t('landing.haveConfig')}</span>
        <button type="button" className="btn" onClick={onImport}>{t('landing.import')}</button>
      </div>
    </main>
  );
}
