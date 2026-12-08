// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { App } from '../src/App';
import { useStore } from '../src/store';
import { getSchema } from '../src/core';
import { TAB_GROUPS, STYLE_GROUPS } from '../src/ui/sections/groups';
import { jumpTo } from '../src/ui/nav';
import en from '../src/i18n/lang/en';
import ru from '../src/i18n/lang/ru';

Element.prototype.scrollIntoView = () => {};
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); };
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) { this.removeAttribute('open'); };

const slice = (n: string) => readFileSync(join(process.cwd(), 'public/locales', `${n}.json`), 'utf8');

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', async (url: string) => new Response(slice(/locales\/([^/]+)\.json/.exec(String(url))?.[1] ?? 'en_us'), { status: 200 }));
  useStore.getState().resetFile('common');
  useStore.getState().resetSample();
  // nothing expanded: the default look
  useStore.setState({ mode: 'full', file: 'common', section: 'minecraft', report: null, lang: 'en', openStyles: {} });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const group = (name: string) => screen.getByRole('region', { name });
const set = (key: string, v: string) => useStore.getState().setValue('common', 'minecraftChatStyle', key, v);

describe('group definitions', () => {
  it('reference existing style parameters, each parameter in one group at most', () => {
    const s = getSchema('common');
    const keys = new Map<string, string[]>();
    for (const sec of ['minecraftChatStyle', 'discordChatStyle']) keys.set(sec, s.sections.find((x) => x.id === sec)!.params.map((p) => p.key));
    const all = [...keys.values()].flat();
    const used: string[] = [];
    for (const g of [...TAB_GROUPS, ...STYLE_GROUPS]) {
      for (const k of g.keys) expect(all, `${g.id}: ${k}`).toContain(k);
      used.push(...g.keys);
      if ('webhookKey' in g && g.webhookKey) expect(g.keys).toContain(g.webhookKey);
    }
    expect(new Set(used).size).toBe(used.length);
  });

  it('every tab group has a title, a description and tab labels in every language', () => {
    for (const lang of [en, ru])
      for (const g of TAB_GROUPS) {
        expect(lang.ui[`tabs.${g.id}`], `${lang.code} ${g.id}`).toBeTruthy();
        expect(lang.ui[`tabs.${g.id}.desc`], `${lang.code} ${g.id}.desc`).toBeTruthy();
        for (const k of g.keys) expect(lang.ui[`tab.${k}`], `${lang.code} tab.${k}`).toBeTruthy();
      }
  });
});

describe('Minecraft styles', () => {
  it('are collapsed by default: title, description and preview, no editor', async () => {
    render(<App />);
    const field = screen.getByText('minecraftPlayerMessageStyle', { selector: 'code' }).closest('.field') as HTMLElement;
    expect(within(field).queryByRole('toolbar')).toBeNull();
    expect(await within(field).findByRole('img', { name: '<Steve> Hello, world!' })).toBeTruthy();
    await userEvent.setup().click(within(field).getByRole('button', { name: 'Edit' }));
    expect(within(field).getByRole('toolbar')).toBeTruthy();
  });

  it('a tab group previews every variant and highlights the active one', async () => {
    const user = userEvent.setup();
    render(<App />);
    const g = group('Advancements');
    expect(within(g).getAllByRole('tab').map((x) => x.textContent)).toEqual(['Task', 'Goal', 'Challenge']);
    const lines = await within(g).findAllByRole('img');
    expect(lines).toHaveLength(3);
    expect(g.querySelector('.mc-line.is-active')?.getAttribute('data-key')).toBe('minecraftPlayerAdvancementTaskStyle');
    // a click on a line opens its tab
    await user.click(g.querySelector('[data-key="minecraftPlayerAdvancementChallengeStyle"]') as HTMLElement);
    expect(within(g).getByRole('tab', { name: /Challenge/ }).getAttribute('aria-selected')).toBe('true');
    expect(within(g).getByText('minecraftPlayerAdvancementChallengeStyle', { selector: 'code' })).toBeTruthy();
  });

  it('tabs show modified and problem marks of hidden variants', () => {
    set('minecraftPlayerAdvancementGoalStyle', '{player} <gold>{advancement}<gold/>');
    set('minecraftPlayerAdvancementChallengeStyle', '{player} {advancment}');
    render(<App />);
    const g = group('Advancements');
    expect(within(within(g).getByRole('tab', { name: /Goal/ })).getByLabelText('Changed from default')).toBeTruthy();
    expect(within(g).getByRole('tab', { name: /Challenge/ }).querySelector('.tab-issue.is-warning')).not.toBeNull();
    expect(within(g).getByRole('tab', { name: /Task/ }).querySelector('.dot, .tab-issue')).toBeNull();
  });

  it('opening the group shows the editor of the active tab; arrows switch tabs', async () => {
    const user = userEvent.setup();
    render(<App />);
    const g = group('Private message');
    expect(within(g).queryByRole('toolbar')).toBeNull();
    await user.click(within(g).getByRole('button', { name: 'Edit' }));
    expect(within(g).getByRole('toolbar')).toBeTruthy();
    const sent = within(g).getByRole('tab', { name: /Sent/ });
    sent.focus();
    await user.keyboard('{ArrowRight}');
    expect(within(g).getByRole('tab', { name: /Received/ }).getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement?.textContent).toContain('Received');
    expect(within(g).getByText('minecraftTellMessageReceivedStyle', { selector: 'code' })).toBeTruthy();
  });

  it('a jump to a hidden variant opens the group on its tab', async () => {
    render(<App />);
    act(() => jumpTo('common', 'minecraftChatStyle.minecraftTeamMessageReceivedStyle'));
    const g = group('Team message');
    expect(within(g).getByRole('tab', { name: /Received/ }).getAttribute('aria-selected')).toBe('true');
    expect(await within(g).findByRole('toolbar')).toBeTruthy();
  });

  it('"Expand all" opens plain fields and groups', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Expand all' }));
    expect(within(group('Advancements')).getByRole('toolbar')).toBeTruthy();
    const field = screen.getByText('minecraftPlayerMessageStyle', { selector: 'code' }).closest('.field') as HTMLElement;
    expect(within(field).getByRole('toolbar')).toBeTruthy();
  });
});
