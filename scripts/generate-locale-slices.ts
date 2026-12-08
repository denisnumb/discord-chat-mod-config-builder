/**
 * Generates public/locales/<locale>.json - small slices of Minecraft + mod translations used by the previews:
 *   tsx scripts/generate-locale-slices.ts <path-to-mod-repo>
 *
 * en_us.json is the base: the game's default language is not in the mod repo (data/minecraft_locales), so en_gb
 * stands in for it (same keys, a handful of spelling differences), overlaid with the mod's own en_us file.
 * Every other file contains only the keys of that locale (Minecraft locale + the mod's translation if it has one);
 * the app falls back to en_us for the rest, exactly like the mod falls back to the game language.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const mod = process.argv[2];
if (!mod) {
  console.error('usage: tsx scripts/generate-locale-slices.ts <path-to-mod-repo>');
  process.exit(1);
}

const PREFIXES = [
  'death.',
  'entity.minecraft.',
  'chat.type.advancement.',
  'commands.message.display.',
  'multiplayer.player.',
  'advancements.story.',
  'advancements.nether.',
  'advancements.adventure.',
  'advancements.end.',
  'discord_chat_mod.server.',
  'discord_chat_mod.discord.forwarded_guild_message',
];
const wanted = (k: string) => PREFIXES.some((p) => k.startsWith(p));
const slice = (data: Record<string, string>) =>
  Object.fromEntries(Object.entries(data).filter(([k]) => wanted(k)).sort(([a], [b]) => a.localeCompare(b)));
const read = (path: string): Record<string, string> => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {});

const mcDir = join(mod, 'data/minecraft_locales');
const modDir = join(mod, 'common/src/main/resources/assets/discord_chat_mod/lang');
const out = new URL('../public/locales/', import.meta.url).pathname;

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const write = (locale: string, data: Record<string, string>) =>
  writeFileSync(join(out, `${locale}.json`), JSON.stringify(data));

write('en_us', slice({ ...read(join(mcDir, 'en_gb.json')), ...read(join(modDir, 'en_us.json')) }));

let count = 1;
for (const f of readdirSync(mcDir).filter((n) => n.endsWith('.json'))) {
  const locale = f.slice(0, -5);
  if (locale === 'en_us') continue;
  write(locale, slice({ ...read(join(mcDir, f)), ...read(join(modDir, f)) }));
  count++;
}
console.log(`${count} locale slices written to public/locales`);
