/** Minimal java.lang.String.format for the conversions the mod uses (%s %d %n$s %%). */
export function javaFormat(template: string, args: (string | number)[]): string {
  let sequential = 0;
  return template.replace(/%(?:(\d+)\$)?([sdSD%])/g, (whole, pos: string | undefined, type: string) => {
    if (type === '%') return '%';
    const index = pos !== undefined ? parseInt(pos, 10) - 1 : sequential++;
    if (index < 0 || index >= args.length) return whole;
    const value = args[index];
    return type === 's' ? String(value) : type === 'S' ? String(value).toUpperCase() : String(value);
  });
}
