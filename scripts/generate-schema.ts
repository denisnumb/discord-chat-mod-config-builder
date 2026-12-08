/**
 * Generates the raw schema from a config file written by the mod itself
 * (keys, defaults, comments, ranges, "Parameters:" placeholder lists).
 *
 *   npm run schema:generate                        write src/core/schema/generated/{common,client}.json
 *   npm run schema:check                           fail if generated files are out of date (CI)
 *   tsx scripts/generate-schema.ts --source DIR --check   compare a newer mod config against the schema (drift check)
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseToml } from 'smol-toml';

export interface GeneratedParam {
  key: string;
  type: 'string' | 'int' | 'boolean' | 'string[]';
  default: string | number | boolean | string[];
  comment: string[] | null;
  range?: { min: number; max: number };
  placeholders?: string[];
}
export interface GeneratedTable {
  path: string[];
  isArray: boolean;
  comment: string[] | null;
  maps?: Record<string, string[] | null>;
  params: GeneratedParam[];
}
export interface GeneratedSchema {
  source: string;
  tables: GeneratedTable[];
}

/** "# text" -> "text"; "#" / "# " -> "" */
export function commentLineText(raw: string): string {
  const t = raw.slice(1);
  return t.startsWith(' ') ? t.slice(1) : t;
}

function typeOf(v: unknown): GeneratedParam['type'] {
  if (typeof v === 'boolean') return 'boolean';
  if (typeof v === 'number' || typeof v === 'bigint') return 'int';
  if (typeof v === 'string') return 'string';
  if (Array.isArray(v)) return 'string[]';
  throw new Error(`Unsupported value type: ${typeof v}`);
}

export function generateFromToml(text: string, source: string): GeneratedSchema {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  // The mod inserts the file header itself. It is separate from the first parameter comment.
  const firstBlank = lines.findIndex((line) => !line.trim());
  const initial = firstBlank > 0 ? lines.slice(0, firstBlank) : [];
  const preamble = initial.every((line) => line.trimStart().startsWith('#')) ? initial : [];
  const tables: GeneratedTable[] = [{ path: [], isArray: false, comment: null, params: [] }];
  let pending: string[] = [];
  let current = tables[0];

  const takeComment = (): string[] | null => {
    const c = pending.length ? pending : null;
    pending = [];
    return c;
  };

  for (let i = preamble.length; i < lines.length; i++) {
    const line = lines[i];
    const t = line.trim();
    if (t === '') continue;

    if (t.startsWith('#')) {
      // keep the line verbatim ("# text", "# " and "#" are different byte sequences in the mod's files)
      pending.push(line.trimStart());
      continue;
    }

    if (t.startsWith('[')) {
      const isArray = t.startsWith('[[');
      const name = t.replace(/^\[\[?/, '').replace(/\]\]?$/, '');
      current = { path: name.split('.'), isArray, comment: takeComment(), params: [] };
      tables.push(current);
      continue;
    }

    // key = value (possibly a multi-line """ string)
    const eq = line.indexOf('=');
    const key = line.slice(0, eq).trim();
    const rest = line.slice(eq + 1).trim();
    let statement = line.trim();
    if (rest.startsWith('"""') && !(rest.length >= 6 && rest.endsWith('"""'))) {
      const parts = [line.trim()];
      while (++i < lines.length) {
        parts.push(lines[i]);
        if (lines[i].trimEnd().endsWith('"""')) break;
      }
      statement = parts.join('\n');
    }
    const value = (parseToml(statement) as Record<string, unknown>)[key];
    const comment = takeComment();
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      (current.maps ??= {})[key] = comment;
      continue;
    }
    const param: GeneratedParam = {
      key,
      type: typeOf(value),
      default: (typeof value === 'bigint' ? Number(value) : value) as GeneratedParam['default'],
      comment,
    };
    for (const raw of comment ?? []) {
      const c = commentLineText(raw);
      const range = /^Range:\s*(-?\d+)\s*~\s*(-?\d+)/.exec(c);
      if (range) param.range = { min: Number(range[1]), max: Number(range[2]) };
      if (c.startsWith('Parameters:')) {
        param.placeholders = [...c.matchAll(/\{([^{}]+)\}/g)].map((m) => m[1]);
      }
    }
    current.params.push(param);
  }
  return { source, tables };
}

// ---- CLI ---------------------------------------------------------------------

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const FILES = ['common', 'client'] as const;

function main() {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const srcIdx = args.indexOf('--source');
  const sourceDir = srcIdx >= 0 ? args[srcIdx + 1] : join(root, 'fixtures');
  let failed = false;

  for (const f of FILES) {
    const fileName = `discord_chat_mod-${f}.toml`;
    const text = readFileSync(join(sourceDir, fileName), 'utf8');
    const json = JSON.stringify(generateFromToml(text, fileName), null, 2) + '\n';
    const outPath = join(root, 'src/core/schema/generated', `${f}.json`);
    if (check) {
      const old = existsSync(outPath) ? readFileSync(outPath, 'utf8') : '';
      if (old !== json) {
        console.error(`✗ ${f}: generated schema differs from ${outPath}`);
        failed = true;
      } else console.log(`✓ ${f}: schema is up to date`);
    } else {
      mkdirSync(dirname(outPath), { recursive: true });
      writeFileSync(outPath, json);
      console.log(`wrote ${outPath}`);
    }
  }
  if (failed) process.exit(1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
