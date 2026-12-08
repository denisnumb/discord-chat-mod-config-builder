import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createModel, getSchema, exportToml } from '../src/core';

const fixture = (f: string) => readFileSync(new URL(`../fixtures/discord_chat_mod-${f}.toml`, import.meta.url), 'utf8');
const withoutHeader = (s: string) => s.slice(s.indexOf('\n', s.indexOf('# └')) + 1).replace(/^\r?\n/, '');
const lf = (s: string) => s.replace(/\r\n/g, '\n');

describe('export of a default model', () => {
  it('common: preserves the mod-generated config below the header', () => {
    const schema = getSchema('common');
    const out = exportToml(schema, createModel('common', schema, { exampleRole: true }));
    expect(out).toBe(lf(withoutHeader(fixture('common'))));
  });
  it('client: preserves the mod-generated config below the header', () => {
    const schema = getSchema('client');
    const out = exportToml(schema, createModel('client', schema));
    expect(out).toBe(lf(withoutHeader(fixture('client'))));
  });
  it('supports CRLF output', () => {
    const schema = getSchema('client');
    const out = exportToml(schema, createModel('client', schema), { eol: 'crlf' });
    expect(out).toBe(withoutHeader(fixture('client')).replace(/\r?\n/g, '\r\n'));
  });
});
