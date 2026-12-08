import { useEffect, useState } from 'react';
import { toHex } from '../../core';
import { plainText, toRuns, type McComponent, type Run, type Translate } from '../../preview/component';

const SCRAMBLE = '!#$%&?0123456789abcdefghijklmnopqrstuvwxyz';

function Obfuscated({ text }: { text: string }) {
  const [shown, setShown] = useState(text);
  useEffect(() => {
    if (typeof window === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const id = setInterval(
      () => setShown(Array.from(text).map((c) => (/\s/.test(c) ? c : SCRAMBLE[Math.floor(Math.random() * SCRAMBLE.length)])).join('')),
      90,
    );
    return () => clearInterval(id);
  }, [text]);
  return <>{shown}</>;
}

/** Minecraft draws a shadow in the text color at 25% brightness. */
const shadowOf = (color: number) => {
  const q = (shift: number) => ((color >> shift) & 255) >> 2;
  return toHex((q(16) << 16) | (q(8) << 8) | q(0));
};

function RunView({ run }: { run: Run }) {
  const { style } = run;
  const color = style.color ?? 0xffffff;
  const deco = [style.underlined ? 'underline' : '', style.strikethrough ? 'line-through' : ''].filter(Boolean).join(' ');
  return (
    <span
      className={style.click ? 'mc-link' : undefined}
      title={style.hover}
      style={{
        color: toHex(color),
        textShadow: `2px 2px 0 ${shadowOf(color)}`,
        fontWeight: style.bold ? 700 : undefined,
        fontStyle: style.italic ? 'italic' : undefined,
        textDecoration: deco || undefined,
      }}
    >
      {style.obfuscated ? <Obfuscated text={run.text} /> : run.text}
    </span>
  );
}

/** Just the chat line (no background scene): for several lines in one scene. */
export function McChatLine({ component, translate }: { component: McComponent; translate: Translate }) {
  const runs = toRuns(component, translate);
  return (
    <div className="mc-chat" role="img" aria-label={plainText(component, translate)}>
      {runs.length === 0 ? <span className="mc-empty">∅</span> : runs.map((r, i) => <RunView key={i} run={r} />)}
    </div>
  );
}

/** A line of Minecraft chat over the game-like background. */
export function McChat({ component, translate }: { component: McComponent; translate: Translate }) {
  return (
    <div className="mc-scene">
      <McChatLine component={component} translate={translate} />
    </div>
  );
}
