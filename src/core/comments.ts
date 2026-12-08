/** Raw comment lines ("# text") -> display lines ("text"), dropping the mod's auto-generated "Default:" / "Range:" lines on request. */
export function commentText(lines: string[] | null, opts: { hideGenerated?: boolean } = {}): string[] {
  if (!lines) return [];
  const out = lines.map((raw) => {
    const t = raw.slice(1);
    return t.startsWith(' ') ? t.slice(1) : t;
  });
  return opts.hideGenerated ? out.filter((l) => !/^(Default|Range):/.test(l)) : out;
}
