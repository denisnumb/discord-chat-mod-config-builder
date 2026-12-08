import { getSchema } from '../core';
import type { ConfigFile } from '../core';
import { useStore } from '../store';
import { jumpTo } from './nav';

const TOKEN_RE = /(\[[^\]\n]+\]\(https?:\/\/[^)\s]+\)|`[^`]+`|\{[A-Za-z_][\w.]*\}|https?:\/\/[^\s<>"'`«»]+|\b[a-z]+(?:[A-Z][a-z0-9]*)+\b)/g;

interface Target { file: ConfigFile; path: string; guild: boolean }

let paramTargets: Map<string, Target> | null = null;
/** Every toml key of both files -> where it lives. Shown as code (and as a link to the field) in plain text. */
function targets(): Map<string, Target> {
  if (!paramTargets) {
    const out = new Map<string, Target>();
    for (const file of ['common', 'client'] as const) {
      const s = getSchema(file);
      for (const t of [s.root, ...s.sections]) t.params.forEach((p) => out.has(p.key) || out.set(p.key, { file, path: p.path, guild: false }));
      if (s.guild) {
        s.guild.params.forEach((p) => out.set(p.key, { file, path: `guilds[0].${p.key}`, guild: true }));
        s.guild.overrides.params.forEach((p) => out.set(p.key, { file, path: `guilds[0].channelOverrides.${p.key}`, guild: true }));
      }
    }
    paramTargets = out;
  }
  return paramTargets;
}

/** Jumps to a parameter: switches the file/section if needed and lets App scroll to it. */
function ParamLink({ name, target }: { name: string; target: Target }) {
  const go = () => jumpTo(target.file, target.path);
  return (
    <button type="button" className="rt-code rt-link" onClick={(e) => { e.preventDefault(); e.stopPropagation(); go(); }}>
      {name}
    </button>
  );
}

/** Inline text: `code` spans, {placeholders} and toml keys as code (keys link to their field), bare URLs as links. */
export function RichText({ text }: { text: string }) {
  const mode = useStore((s) => s.mode);
  const guilds = useStore((s) => s.models.common.guilds.length);
  const parts = text.split(TOKEN_RE);
  const asKey = (name: string, key: number) => {
    const target = targets().get(name);
    if (!target) return null;
    if (mode !== 'full' || (target.guild && guilds === 0)) return <code key={key} className="rt-code">{name}</code>;
    return <ParamLink key={key} name={name} target={target} />;
  };
  return (
    <>
      {parts.map((p, i) => {
        if (i % 2 === 0) return p;
        const md = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(p);
        if (md) return <a key={i} href={md[2]} target="_blank" rel="noreferrer noopener">{md[1]}</a>;
        if (p.startsWith('`')) return asKey(p.slice(1, -1), i) ?? <code key={i} className="rt-code">{p.slice(1, -1)}</code>;
        if (p.startsWith('{')) return <code key={i} className="rt-code">{p}</code>;
        if (/^https?:/.test(p)) return <a key={i} href={p} target="_blank" rel="noreferrer noopener">{p}</a>;
        return asKey(p, i) ?? p;
      })}
    </>
  );
}
