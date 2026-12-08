// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { App } from '../src/App';
import { useStore } from '../src/store';

Element.prototype.scrollIntoView = () => {};
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); };
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) { this.removeAttribute('open'); };

const slice = (n: string) => readFileSync(join(process.cwd(), 'public/locales', `${n}.json`), 'utf8');

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', async (url: string) => {
    const name = /locales\/([^/]+)\.json/.exec(String(url))?.[1] ?? 'en_us';
    return new Response(slice(name), { status: 200 });
  });
  useStore.getState().resetFile('common');
  useStore.getState().resetSample();
  useStore.setState({ mode: 'full', file: 'common', section: 'minecraft', report: null, lang: 'en' });
  useStore.getState().setAllStylesOpen(true);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const values = () => useStore.getState().models.common.values.minecraftChatStyle ?? {};

describe('Minecraft style editor', () => {
  it('shows a live chat preview of the default template', async () => {
    render(<App />);
    const box = await screen.findByRole('img', { name: '<Steve> Hello, world!' });
    expect(box).toBeTruthy();
  });

  it('clicking a placeholder inserts it at the caret and updates the model and the preview', async () => {
    const user = userEvent.setup();
    render(<App />);
    const area = screen.getByLabelText(/minecraftPlayerMessageStyle/) as HTMLTextAreaElement;
    fireEvent.change(area, { target: { value: '[] ' } });
    area.setSelectionRange(1, 1);
    const field = area.closest('.field') as HTMLElement;
    await user.click(within(field).getByTitle('Player name'));
    expect(area.value).toBe('[{player}] ');
    expect(values().minecraftPlayerMessageStyle).toBe('[{player}] ');
    expect(await screen.findByRole('img', { name: '[Steve]' })).toBeTruthy();
  });

  it('bold button wraps the selection', async () => {
    const user = userEvent.setup();
    render(<App />);
    const area = screen.getByLabelText(/minecraftPlayerMessageStyle/) as HTMLTextAreaElement;
    const field = area.closest('.field') as HTMLElement;
    area.setSelectionRange(1, 9); // {player}
    await user.click(within(field).getByRole('button', { name: 'Bold' }));
    expect(area.value).toBe('<**{player}**> {message}');
  });

  it('color swatch wraps the selection in tags with the color name', async () => {
    const user = userEvent.setup();
    render(<App />);
    const area = screen.getByLabelText(/minecraftPlayerMessageStyle/) as HTMLTextAreaElement;
    const field = area.closest('.field') as HTMLElement;
    area.setSelectionRange(1, 9);
    await user.click(within(field).getByRole('button', { name: 'Color' }));
    await user.click(screen.getByRole('button', { name: 'red' }));
    expect(area.value).toBe('<<red>{player}<red/>> {message}');
    await waitFor(() => expect(screen.getAllByRole('img').some((e) => e.getAttribute('aria-label') === '<Steve> Hello, world!')).toBe(true));
  });

  it('reverting to the default text removes the stored value', async () => {
    const user = userEvent.setup();
    render(<App />);
    const area = screen.getByLabelText(/minecraftPlayerMessageStyle/) as HTMLTextAreaElement;
    await user.type(area, 'x');
    expect(values().minecraftPlayerMessageStyle).toBeDefined();
    await user.type(area, '{Backspace}');
    expect(values().minecraftPlayerMessageStyle).toBeUndefined();
  });

  it('uses modLocale for translated phrases', async () => {
    useStore.getState().setValue('common', '', 'modLocale', 'ru_ru');
    render(<App />);
    expect(await screen.findByRole('img', { name: /Steve присоединился к игре/ })).toBeTruthy();
  });

  it('sample data changes the preview', async () => {
    const user = userEvent.setup();
    render(<App />);
    const input = screen.getByLabelText('Player', { selector: 'input' });
    fireEvent.change(input, { target: { value: 'Herobrine' } });
    expect(await screen.findByRole('img', { name: '<Herobrine> Hello, world!' })).toBeTruthy();
    expect(user).toBeTruthy();
  });

  it('link color editor: picking a stop writes the gradient', async () => {
    const user = userEvent.setup();
    render(<App />);
    const input = screen.getByLabelText(/minecraftChatLinkColor/) as HTMLInputElement;
    const field = input.closest('.field') as HTMLElement;
    await user.click(within(field).getByRole('button', { name: '+ color' }));
    expect(input.value).toBe('#00b7ff;#00b7ff');
  });
});
