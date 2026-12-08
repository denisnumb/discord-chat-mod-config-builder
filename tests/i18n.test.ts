import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { LANGS, interpolate, translate } from '../src/i18n';
import { allParams, channelCategories, getSchema } from '../src/core';
import { navFor } from '../src/ui/nav';

const root = new URL('..', import.meta.url).pathname;
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const walk = (dir: string): string[] =>
  readdirSync(join(root, dir)).flatMap((f) => {
    const rel = join(dir, f);
    return statSync(join(root, rel)).isDirectory() ? walk(rel) : [rel];
  });

const en = LANGS.find((l) => l.code === 'en')!;
const ru = LANGS.find((l) => l.code === 'ru')!;

describe('i18n', () => {
  it('registers English and Russian automatically (English first)', () => {
    expect(LANGS.map((l) => l.code)).toEqual(['en', 'ru']);
  });

  it('every language has exactly the interface keys of English', () => {
    for (const lang of LANGS) {
      expect(Object.keys(lang.ui).sort(), lang.code).toEqual(Object.keys(en.ui).sort());
    }
  });

  it('every translation key used in the UI source exists', () => {
    const used = new Set<string>();
    for (const f of walk('src/ui').concat('src/App.tsx')) {
      if (!/\.tsx?$/.test(f)) continue;
      for (const m of read(f).matchAll(/\bt\(\s*'([^']+)'/g)) used.add(m[1]);
    }
    expect(used.size).toBeGreaterThan(30);
    expect([...used].filter((k) => !(k in en.ui))).toEqual([]);
  });

  it('every issue code produced by the core has a message', () => {
    const codes = new Set<string>(['import.unknownFile']);
    const re = /'((?:toml|value|list|locale|url|snowflake|color|json|placeholder|discord|webhook|guild|guilds|permissions|role|token|logs|overrides|timestamp)\.[A-Za-z]+|embed\.colorInvalid)'/g;
    for (const f of ['src/core/validate.ts', 'src/core/toml-read.ts']) for (const m of read(f).matchAll(re)) codes.add(m[1]);
    expect(codes.size).toBeGreaterThan(30);
    expect([...codes].filter((c) => !(`issue.${c}` in en.ui))).toEqual([]);
  });

  it('every channel category has a label in every language', () => {
    const s = getSchema('common');
    for (const c of channelCategories(s)) for (const lang of LANGS) expect(lang.ui[`channel.${c.key}`], `${lang.code} ${c.key}`).toBeTruthy();
  });

  it('every navigation section has a title and description', () => {
    for (const file of ['common', 'client'] as const)
      for (const item of navFor(file)) {
        expect(en.ui[`section.${item.id}`], item.id).toBeTruthy();
        expect(en.ui[`section.${item.id}.desc`], item.id).toBeTruthy();
      }
  });

  it('Russian describes every parameter of the sections editable in M2, and nothing unknown', () => {
    const paths = new Set<string>();
    for (const file of ['common', 'client'] as const) {
      const s = getSchema(file);
      for (const p of allParams(s)) paths.add(p.path);
      if (s.guild) for (const p of [...s.guild.params, ...s.guild.linking.params, ...s.guild.slash.params, ...s.guild.role.params, ...s.guild.overrides.params]) paths.add(p.path);
    }
    const unknown = Object.keys(ru.params).filter((k) => !paths.has(k));
    expect(unknown).toEqual([]);

    const m2 = (path: string) => !/^(minecraftChatStyle|discordChatStyle)\./.test(path);
    // channel categories are described by the editor itself (channel.<key> labels)
    const isChannel = (p: string) => /^guilds\.channelOverrides\./.test(p) && !p.endsWith('.duplicateMessages');
    const missing = [...paths].filter(m2).filter((p) => !isChannel(p)).filter((p) => !ru.params[p]);
    expect(missing).toEqual([]);
  });

  it('interpolation keeps unknown variables and handles braces around variables', () => {
    expect(interpolate('a {x} b {y}', { x: 1 })).toBe('a 1 b {y}');
    expect(translate('ru', 'issue.placeholder.unknown', { name: 'plyer' })).toContain('{plyer}');
    expect(translate('xx', 'nav.sections')).toBe('Sections'); // unknown language -> English
    expect(translate('en', 'no.such.key')).toBe('no.such.key');
  });
});
