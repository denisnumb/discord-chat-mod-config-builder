import type { ConfigFile } from '../core';
import { useStore } from '../store';

export interface NavItem {
  id: string;
  kind: 'params' | 'guilds';
  /** Schema table id; '' = root table. */
  table: string;
}

const COMMON: NavItem[] = [
  { id: 'general', kind: 'params', table: '' },
  { id: 'accountLinking', kind: 'params', table: 'accountLinking' },
  { id: 'webMap', kind: 'params', table: 'webMap' },
  { id: 'api', kind: 'params', table: 'api' },
  { id: 'logs', kind: 'params', table: 'logsConfig' },
  { id: 'webhook', kind: 'params', table: 'webhookModeConfig' },
  { id: 'proxy', kind: 'params', table: 'discordProxyConfig' },
  { id: 'guilds', kind: 'guilds', table: 'guilds' },
  { id: 'minecraft', kind: 'params', table: 'minecraftChatStyle' },
  { id: 'discord', kind: 'params', table: 'discordChatStyle' },
];
const CLIENT: NavItem[] = [{ id: 'client', kind: 'params', table: '' }];

export const navFor = (file: ConfigFile): NavItem[] => (file === 'common' ? COMMON : CLIENT);

/** Which navigation section shows the field with this issue/field path. */
export function sectionOfPath(file: ConfigFile, path: string): string {
  const items = navFor(file);
  if (path.startsWith('guilds')) return 'guilds';
  const head = path.split('.')[0];
  const hit = items.find((i) => i.table !== '' && i.table === head);
  return hit?.id ?? items.find((i) => i.table === '')!.id;
}

/** Element id used for scrolling to a field. */
export const fieldDomId = (path: string) => 'field-' + path.replace(/[^A-Za-z0-9_-]/g, '_');

// ---- browser history for jumps to a parameter (links in descriptions, the issues panel) -------------------------

interface HistoryEntry { mode: 'quick' | 'full' | null; file: ConfigFile; section: string; y?: number; path?: string }

const snapshot = (): HistoryEntry => {
  const s = useStore.getState();
  return { mode: s.mode, file: s.file, section: s.section, y: window.scrollY };
};

/**
 * Opens the field of `path` in the full editor and records the jump in the browser history,
 * so Back (or the mouse's back button) returns to where the user was, scroll position included.
 */
export function jumpTo(file: ConfigFile, path: string) {
  const here = snapshot();
  history.replaceState({ ...(history.state ?? {}), dcm: here }, '');
  const s = useStore.getState();
  if (s.mode !== 'full') s.setMode('full');
  if (useStore.getState().file !== file) useStore.getState().setFile(file);
  const section = sectionOfPath(file, path);
  useStore.getState().setSection(section);
  useStore.getState().setFocusPath(path);
  history.pushState({ dcm: { mode: 'full', file, section, path } satisfies HistoryEntry }, '');
}

/** Restores the view of a history entry created by jumpTo (popstate). */
export function restoreFromHistory(state: unknown) {
  const e = (state as { dcm?: HistoryEntry } | null)?.dcm;
  if (!e) return;
  const s = useStore.getState();
  if (s.mode !== e.mode) s.setMode(e.mode);
  if (useStore.getState().file !== e.file) useStore.getState().setFile(e.file);
  useStore.getState().setSection(e.section);
  if (e.path) useStore.getState().setFocusPath(e.path);
  else if (typeof e.y === 'number') {
    const y = e.y;
    // after the section has rendered
    requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo({ top: y })));
  }
}
