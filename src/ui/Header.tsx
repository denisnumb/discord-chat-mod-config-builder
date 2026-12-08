import { LANGS } from '../i18n';
import { useStore } from '../store';
import type { Theme } from '../store';
import { useT } from './useT';
import { MOD_VERSION } from '../core';
import { Select } from './fields/Select';
import { confirmDialog } from './ConfirmDialog';

export const LOGO = `${import.meta.env.BASE_URL}logo.png`;

export const Icon = ({ d, size = 16 }: { d: string; size?: number }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
);

const SUN = 'M8 4.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7zM8 1v1.5M8 13.5V15M1 8h1.5M13.5 8H15M3 3l1 1M12 12l1 1M3 13l1-1M12 4l1-1';
const MOON = 'M13.5 9.5A5.5 5.5 0 016.5 2.5a5.5 5.5 0 107 7z';

const systemDark = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches === true;

/** Sun/moon toggle. Until the first click the theme follows the system ("auto"). */
function ThemeButton({ theme, setTheme }: { theme: Theme; setTheme: (t: Theme) => void }) {
  const t = useT();
  const dark = theme === 'dark' || (theme === 'auto' && systemDark());
  const label = t(dark ? 'theme.toLight' : 'theme.toDark');
  return (
    <button type="button" className="btn icon-btn" aria-label={label} title={label} onClick={() => setTheme(dark ? 'light' : 'dark')}>
      <Icon d={dark ? SUN : MOON} size={18} />
    </button>
  );
}

export function Header({ onImport, onExport, errors }: { onImport: () => void; onExport: () => void; errors: number }) {
  const t = useT();
  const { lang, setLang, theme, setTheme, file, resetFile, mode, setMode } = useStore();

  return (
    <header className="topbar">
      <button type="button" className="brand" onClick={() => setMode(null)} title={t('mode.choose')}>
        <img src={LOGO} alt="" width={42} height={42} className="brand-logo" />
        <span className="brand-text">
          <span className="brand-title">Discord &amp; Chat Images<span className="brand-version" title={t('app.version', { version: MOD_VERSION })}>{MOD_VERSION}</span></span>
          <span className="brand-sub">{t('app.subtitle')}</span>
        </span>
      </button>
      {mode !== null && (
        <div className="mode-switch" role="tablist" aria-label={t('mode.label')}>
          {(['quick', 'full'] as const).map((m) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} className={`mode-btn${mode === m ? ' is-active' : ''}`} onClick={() => setMode(m)}>
              {t(`mode.${m}`)}
            </button>
          ))}
        </div>
      )}
      <div className="topbar-spacer" />
      <div className="topbar-tools">
        <label className="select-label">
          <span className="sr-only">{t('header.language')}</span>
          <Icon d="M8 1.5a6.5 6.5 0 100 13 6.5 6.5 0 000-13zM1.5 8h13M8 1.5c2 2 2 11 0 13M8 1.5c-2 2-2 11 0 13" />
          <Select className="input-inline" value={lang} ariaLabel={t('header.language')} onChange={setLang}
            options={LANGS.map((l) => ({ value: l.code, label: l.name }))} />
        </label>
        <ThemeButton theme={theme} setTheme={setTheme} />
        <button type="button" className="btn" onClick={onImport}><Icon d="M8 13V3M4 7l4-4 4 4" /> {t('header.import')}</button>
        {mode !== null && (
          <button type="button" className="btn btn-primary" onClick={onExport}>
            <Icon d="M8 3v10M4 9l4 4 4-4" /> {t('header.export')}{errors > 0 && <span className="badge badge-error" aria-label={`${errors}`}>{errors}</span>}
          </button>
        )}
        {mode === 'full' && (
          <button type="button" className="btn btn-ghost" title={t('header.reset')} aria-label={t('header.reset')}
            onClick={async () => { if (await confirmDialog(t('reset.confirm', { file: t(`file.${file}`) }), { confirmLabel: t('header.resetShort'), danger: true })) resetFile(file); }}>
            {t('header.resetShort')}
          </button>
        )}
      </div>
    </header>
  );
}
