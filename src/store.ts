import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import {
  createGuild, createModel, detectFileKind, getSchema, importToml, newUid,
} from './core';
import type { ConfigFile, ConfigModel, ExportOptions, Guild, Issue, Value } from './core';
import { detectLang } from './i18n';
import { DEFAULT_SAMPLE, type PreviewSample } from './preview/env';
import { ALL_GROUP_TOGGLE_KEYS } from './ui/sections/groups';

export type Theme = 'auto' | 'light' | 'dark';
/** null = the start screen where the user picks one. */
export type SetupMode = 'quick' | 'full' | null;

export interface ImportReport {
  /** null when the file kind could not be determined / TOML is invalid. */
  file: ConfigFile | null;
  issues: Issue[];
}

interface State {
  mode: SetupMode;
  /** Current step of the quick setup. */
  quickStep: number;
  /** Expanded Discord style editors (by param path or "group:<id>"); collapsed by default. */
  openStyles: Record<string, boolean>;
  lang: string;
  theme: Theme;
  file: ConfigFile;
  section: string;
  models: Record<ConfigFile, ConfigModel>;
  exportOptions: Required<ExportOptions>;
  report: ImportReport | null;
  /** Sample data used by all previews. */
  sample: PreviewSample;
  /** Set by the issues panel: field path to scroll to after a section switch. */
  focusPath: string | null;

  setMode: (mode: SetupMode) => void;
  setQuickStep: (step: number) => void;
  setStyleOpen: (key: string, open: boolean) => void;
  setAllStylesOpen: (open: boolean) => void;
  setLang: (lang: string) => void;
  setTheme: (theme: Theme) => void;
  setFile: (file: ConfigFile) => void;
  setSection: (section: string) => void;
  setExportOptions: (o: Partial<Required<ExportOptions>>) => void;
  setFocusPath: (p: string | null) => void;
  setSample: (patch: Partial<PreviewSample>) => void;
  resetSample: () => void;
  dismissReport: () => void;

  setValue: (file: ConfigFile, sectionId: string, key: string, value: Value | undefined) => void;
  addGuild: () => void;
  removeGuild: (uid: string) => void;
  setGuildParam: (uid: string, key: string, value: Value | undefined) => void;
  /** Immutable update of one guild. */
  updateGuild: (uid: string, fn: (g: Guild) => Guild) => void;
  duplicateGuild: (uid: string) => void;

  importText: (text: string) => ImportReport;
  resetFile: (file: ConfigFile) => void;
}

const fresh = (file: ConfigFile): ConfigModel => createModel(file, getSchema(file), { exampleRole: false });

const withoutKey = <T extends Record<string, unknown>>(o: T, key: string): T => {
  const { [key]: _drop, ...rest } = o;
  return rest as T;
};

/** Style editors that start collapsed (title, description and preview stay visible). */
export const COLLAPSIBLE_KINDS: string[] = ['mc-template', 'json-template', 'str-template'];

export const FIRST_SECTION: Record<ConfigFile, string> = { common: 'general', client: 'client' };

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      mode: null,
      quickStep: 0,
      openStyles: {},
      lang: detectLang(),
      theme: 'auto',
      file: 'common',
      section: 'general',
      models: { common: fresh('common'), client: fresh('client') },
      exportOptions: { comments: true, omitDefaults: false, eol: 'lf' },
      report: null,
      focusPath: null,
      sample: DEFAULT_SAMPLE,

      setMode: (mode) => set(mode === 'quick' ? { mode, file: 'common', section: FIRST_SECTION.common } : { mode }),
      setQuickStep: (quickStep) => set({ quickStep }),
      setStyleOpen: (key, open) => set((s) => ({ openStyles: { ...s.openStyles, [key]: open } })),
      setAllStylesOpen: (open) => {
        if (!open) return set({ openStyles: {} });
        const styles = getSchema('common').sections
          .filter((x) => x.id === 'discordChatStyle' || x.id === 'minecraftChatStyle')
          .flatMap((x) => x.params)
          .filter((p) => COLLAPSIBLE_KINDS.includes(p.kind));
        const keys = [...styles.map((p) => p.path), ...ALL_GROUP_TOGGLE_KEYS];
        set({ openStyles: Object.fromEntries(keys.map((k) => [k, true])) });
      },
      setLang: (lang) => set({ lang }),
      setTheme: (theme) => set({ theme }),
      setFile: (file) => set({ file, section: FIRST_SECTION[file], report: null }),
      setSection: (section) => set({ section }),
      setExportOptions: (o) => set((s) => ({ exportOptions: { ...s.exportOptions, ...o } })),
      setFocusPath: (focusPath) => set({ focusPath }),
      setSample: (patch) => set((s) => ({ sample: { ...s.sample, ...patch } })),
      resetSample: () => set({ sample: DEFAULT_SAMPLE }),
      dismissReport: () => set({ report: null }),

      setValue: (file, sectionId, key, value) =>
        set((s) => {
          const m = s.models[file];
          const current = m.values[sectionId] ?? {};
          const next = value === undefined ? withoutKey(current, key) : { ...current, [key]: value };
          return { models: { ...s.models, [file]: { ...m, values: { ...m.values, [sectionId]: next } } } };
        }),

      addGuild: () =>
        set((s) => {
          const m = s.models.common;
          const g = createGuild(getSchema('common'), { exampleRole: false });
          return { models: { ...s.models, common: { ...m, guilds: [...m.guilds, g] } } };
        }),
      removeGuild: (uid) =>
        set((s) => {
          const m = s.models.common;
          return { models: { ...s.models, common: { ...m, guilds: m.guilds.filter((g) => g.uid !== uid) } } };
        }),
      setGuildParam: (uid, key, value) =>
        get().updateGuild(uid, (g) => ({ ...g, params: value === undefined ? withoutKey(g.params, key) : { ...g.params, [key]: value } })),
      updateGuild: (uid, fn) =>
        set((s) => {
          const m = s.models.common;
          return { models: { ...s.models, common: { ...m, guilds: m.guilds.map((g) => (g.uid === uid ? fn(g) : g)) } } };
        }),
      duplicateGuild: (uid) =>
        set((s) => {
          const m = s.models.common;
          const i = m.guilds.findIndex((g) => g.uid === uid);
          if (i < 0) return s;
          const src = m.guilds[i];
          // the copy gets no guildId: duplicate ids are skipped by the mod
          const copy: Guild = {
            ...structuredClone(src),
            uid: newUid(),
            params: withoutKey(src.params, 'guildId'),
          };
          const guilds = [...m.guilds];
          guilds.splice(i + 1, 0, copy);
          return { models: { ...s.models, common: { ...m, guilds } } };
        }),

      importText: (text) => {
        const schemas = { common: getSchema('common'), client: getSchema('client') };
        const kind = detectFileKind(text, schemas);
        if (!kind) {
          // distinguish "invalid TOML" from "not one of our files"
          const attempt = importToml(schemas.common, text);
          const report: ImportReport = {
            file: null,
            issues: attempt.model ? [{ severity: 'error', code: 'import.unknownFile', path: '' }] : attempt.issues,
          };
          set({ report });
          return report;
        }
        const { model, issues } = importToml(schemas[kind], text);
        const report: ImportReport = { file: model ? kind : null, issues };
        if (model) {
          set((s) => ({
            models: { ...s.models, [kind]: model },
            file: kind,
            section: FIRST_SECTION[kind],
            report,
            // an imported config always opens in the full editor
            mode: 'full',
          }));
        } else {
          set({ report });
        }
        return report;
      },

      resetFile: (file) => set((s) => ({ models: { ...s.models, [file]: fresh(file) }, report: null })),
    }),
    {
      name: 'dcm-config-builder',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      // the bot token and proxy password are never written to localStorage
      partialize: (s) => ({
        mode: s.mode,
        quickStep: s.quickStep,
        lang: s.lang,
        theme: s.theme,
        file: s.file,
        exportOptions: s.exportOptions,
        sample: s.sample,
        models: {
          common: stripSecrets(s.models.common),
          client: s.models.client,
        },
      }),
      merge: (persisted, current) => {
        const p = persisted as Partial<State> | undefined;
        if (!p) return current;
        const file: ConfigFile = p.file === 'client' ? 'client' : 'common';
        return {
          ...current,
          lang: typeof p.lang === 'string' ? p.lang : current.lang,
          theme: p.theme === 'light' || p.theme === 'dark' ? p.theme : 'auto',
          file,
          section: FIRST_SECTION[file],
          exportOptions: { ...current.exportOptions, ...(p.exportOptions ?? {}) },
          sample: { ...DEFAULT_SAMPLE, ...(p.sample ?? {}) },
          models: {
            common: sanitize('common', p.models?.common) ?? current.models.common,
            client: sanitize('client', p.models?.client) ?? current.models.client,
          },
        };
      },
    },
  ),
);

function stripSecrets(m: ConfigModel): ConfigModel {
  return {
    ...m,
    values: {
      ...m.values,
      '': withoutKey(m.values[''] ?? {}, 'discordBotToken'),
      discordProxyConfig: withoutKey(m.values.discordProxyConfig ?? {}, 'proxyPassword'),
    },
  };
}

/** Accepts only well-formed persisted models; anything else falls back to defaults. */
function sanitize(file: ConfigFile, raw: unknown): ConfigModel | null {
  const m = raw as ConfigModel | undefined;
  if (!m || m.file !== file || typeof m.values !== 'object' || !Array.isArray(m.guilds)) return null;
  const base = fresh(file);
  for (const id of Object.keys(base.values)) {
    const v = m.values[id];
    if (v && typeof v === 'object') base.values[id] = v;
  }
  base.guilds = m.guilds.filter((g) => g && typeof g.uid === 'string' && g.params && g.slash && g.overrides)
    .map((g) => ({ ...createGuild(getSchema(file)), ...g }));
  return base;
}
