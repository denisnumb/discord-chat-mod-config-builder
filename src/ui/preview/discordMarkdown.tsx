import { useEffect, useState, type ReactNode } from 'react';
import { useStore } from '../../store';

interface Opts { links: boolean }

function Spoiler({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState(false);
  return (
    <span className={`dc-spoiler${shown ? ' is-shown' : ''}`} role="button" tabIndex={0} onClick={() => setShown((v) => !v)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setShown((v) => !v); }}>
      <span>{children}</span>
    </span>
  );
}

const RELATIVE_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60], ['second', 1],
];

export function formatDiscordTimestamp(unix: number, style: string, lang: string, now: number): string {
  const d = new Date(unix * 1000);
  if (Number.isNaN(d.getTime())) return String(unix);
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(lang, o).format(d);
  switch (style) {
    case 't': return f({ hour: '2-digit', minute: '2-digit' });
    case 'T': return f({ hour: '2-digit', minute: '2-digit', second: '2-digit' });
    case 'd': return f({ day: '2-digit', month: '2-digit', year: 'numeric' });
    case 'D': return f({ day: 'numeric', month: 'long', year: 'numeric' });
    case 'F': return f({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    case 'R': {
      const diff = unix - Math.floor(now / 1000);
      const abs = Math.abs(diff);
      const [unit, size] = RELATIVE_UNITS.find(([, sz]) => abs >= sz) ?? ['second', 1];
      return new Intl.RelativeTimeFormat(lang, { numeric: 'always' }).format(Math.trunc(diff / size), unit);
    }
    default: return f({ day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }); // f
  }
}

/** <t:unix:style> - localized by the UI language, relative ones tick. */
function DiscordTimestamp({ unix, style }: { unix: number; style: string }) {
  const lang = useStore((s) => s.lang);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (style !== 'R') return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [style]);
  return <span className="dc-timestamp" title={new Date(unix * 1000).toLocaleString(lang)}>{formatDiscordTimestamp(unix, style, lang, now)}</span>;
}

type Rule = { re: RegExp; render: (m: RegExpExecArray, inner: (s: string) => ReactNode[], key: number, o: Opts) => ReactNode };

const RULES: Rule[] = [
  { re: /\\([*_~|`\\>#@<\[\]()-])/, render: (m) => m[1] },
  { re: /`([^`\n]+)`/, render: (m, _i, k) => <code key={k} className="dc-code">{m[1]}</code> },
  { re: /\[([^\n]+?)\]\(<(https?:\/\/[^<>\s]+)>\)/, render: (m, inner, k, o) =>
      o.links ? <a key={k} className="dc-link" href={m[2]} target="_blank" rel="noreferrer noopener">{inner(m[1])}</a> : m[0] },
  { re: /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/, render: (m, inner, k, o) =>
      o.links ? <a key={k} className="dc-link" href={m[2]} target="_blank" rel="noreferrer noopener">{inner(m[1])}</a> : m[0] },
  { re: /\|\|([\s\S]+?)\|\|/, render: (m, inner, k) => <Spoiler key={k}>{inner(m[1])}</Spoiler> },
  { re: /\*\*([\s\S]+?)\*\*(?!\*)/, render: (m, inner, k) => <strong key={k}>{inner(m[1])}</strong> },
  { re: /__([\s\S]+?)__(?!_)/, render: (m, inner, k) => <u key={k}>{inner(m[1])}</u> },
  { re: /~~([\s\S]+?)~~/, render: (m, inner, k) => <s key={k}>{inner(m[1])}</s> },
  { re: /\*([^*\s][^*]*?)\*(?!\*)/, render: (m, inner, k) => <em key={k}>{inner(m[1])}</em> },
  { re: /(?<![A-Za-z0-9])_([^_\s][^_]*?)_(?![A-Za-z0-9_])/, render: (m, inner, k) => <em key={k}>{inner(m[1])}</em> },
  { re: /https?:\/\/[^\s<>]+/, render: (m, _i, k) => <a key={k} className="dc-link" href={m[0]} target="_blank" rel="noreferrer noopener">{m[0]}</a> },
  { re: /<t:(-?\d{1,13})(?::([tTdDfFR]))?>/, render: (m, _i, k) => <DiscordTimestamp key={k} unix={Number(m[1])} style={m[2] ?? 'f'} /> },
  { re: /<@[!&]?\d+>/, render: (m, _i, k) => <span key={k} className="dc-mention">{m[0].includes('&') ? '@role' : '@user'}</span> },
  { re: /<#\d+>/, render: (_m, _i, k) => <span key={k} className="dc-mention">#channel</span> },
  { re: /<a?:([A-Za-z0-9_]+):\d+>/, render: (m, _i, k) => <span key={k} className="dc-emoji" title={m[1]}>:{m[1]}:</span> },
];

function inline(text: string, o: Opts): ReactNode[] {
  const out: ReactNode[] = [];
  let rest = text;
  let key = 0;
  const inner = (s: string) => inline(s, o);
  while (rest) {
    let best: { m: RegExpExecArray; rule: Rule } | null = null;
    for (const rule of RULES) {
      const m = rule.re.exec(rest);
      if (m && (best === null || m.index < best.m.index)) best = { m, rule };
    }
    if (!best) { out.push(rest); break; }
    if (best.m.index > 0) out.push(rest.slice(0, best.m.index));
    out.push(best.rule.render(best.m, inner, key++, o));
    rest = rest.slice(best.m.index + best.m[0].length);
  }
  return out;
}

/** Discord-flavoured markdown (the subset that matters for the mod's messages). */
export function DiscordMarkdown({ text, links = true }: { text: string; links?: boolean }) {
  const o = { links };
  const blocks: ReactNode[] = [];
  const lines = text.split('\n');
  let i = 0;
  let key = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith('```')) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith('```')) body.push(lines[i++]);
      i++;
      // first line after the fence may be a language tag
      const lang = line.slice(3).trim();
      blocks.push(<pre key={key++} className="dc-pre" data-lang={lang || undefined}>{body.join('\n')}</pre>);
    } else if (line.startsWith('> ')) {
      const q: string[] = [];
      while (i < lines.length && lines[i].startsWith('> ')) q.push(lines[i++].slice(2));
      blocks.push(<blockquote key={key++} className="dc-quote">{q.map((l, n) => <div key={n}>{inline(l, o)}</div>)}</blockquote>);
    } else {
      const h = /^(#{1,3}) (.+)/.exec(line);
      if (h) blocks.push(<div key={key++} className={`dc-h dc-h${h[1].length}`}>{inline(h[2], o)}</div>);
      else if (line.startsWith('-# ')) blocks.push(<div key={key++} className="dc-sub">{inline(line.slice(3), o)}</div>);
      else blocks.push(<div key={key++} className="dc-line">{line === '' ? <br /> : inline(line, o)}</div>);
      i++;
    }
  }
  return <>{blocks}</>;
}
