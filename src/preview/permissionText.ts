import { NAMED_COLORS } from '../core/colors';
import { append, literal, type McStyle } from './component';

const colors = ['black', 'darkblue', 'darkgreen', 'darkaqua', 'darkred', 'darkpurple', 'gold', 'grey',
  'darkgrey', 'blue', 'green', 'aqua', 'red', 'lightpurple', 'yellow', 'white'];
const formats: Record<string, keyof Pick<McStyle, 'bold' | 'italic' | 'underlined' | 'strikethrough' | 'obfuscated'>> = {
  k: 'obfuscated', l: 'bold', m: 'strikethrough', n: 'underlined', o: 'italic',
};

/** LegacyTextUtils.toComponent, used for LuckPerms meta and FTB name_format. */
export function permissionText(source: string) {
  const root = literal('');
  let style: McStyle = {};
  let pos = 0;
  for (const match of source.matchAll(/[&§](#[a-f0-9]{6}|x(?:[&§][a-f0-9]){6}|[0-9a-fk-or])/gi)) {
    if (match.index > pos) append(root, literal(source.slice(pos, match.index), style));
    const code = match[1].toLowerCase();
    if (code.length > 1) style = { color: parseInt(code.slice(1).replace(/[&§]/g, ''), 16) };
    else if (code === 'r') style = {};
    else if (formats[code]) style = { ...style, [formats[code]]: true };
    else style = { color: NAMED_COLORS[colors[parseInt(code, 16)]] };
    pos = match.index + match[0].length;
  }
  return append(root, literal(source.slice(pos), style));
}
