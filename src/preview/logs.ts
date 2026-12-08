/**
 * Log4j PatternLayout subset for serverLogsPattern, and the command-log decision of MinecraftEvents.handleCommandExecution.
 */

export type LogLevel = 'ERROR' | 'WARN' | 'INFO' | 'DEBUG';

export interface LogEvent {
  time: Date;
  thread: string;
  level: LogLevel;
  /** Fully qualified logger name. */
  logger: string;
  message: string;
}

const RANK: Record<LogLevel, number> = { ERROR: 0, WARN: 1, INFO: 2, DEBUG: 3 };

/** `serverLogsToDiscordLoggingLevel`: appender level ERROR / WARN / INFO (anything else = INFO). */
export function levelPasses(setting: string, level: LogLevel): boolean {
  const max = setting === 'ERROR' ? 0 : setting === 'WARN' ? 1 : 2;
  return RANK[level] <= max;
}

export function sampleEvents(now: Date): LogEvent[] {
  const at = (s: number) => new Date(now.getTime() - s * 1000);
  return [
    { time: at(40), thread: 'Server thread', level: 'INFO', logger: 'net.minecraft.server.MinecraftServer', message: 'Done (3.412s)! For help, type "help"' },
    { time: at(31), thread: 'Server thread', level: 'INFO', logger: 'net.minecraft.server.dedicated.DedicatedServer', message: 'Steve joined the game' },
    { time: at(22), thread: 'Server thread', level: 'WARN', logger: 'net.minecraft.server.MinecraftServer', message: "Can't keep up! Is the server overloaded? Running 2312ms or 46 ticks behind" },
    { time: at(12), thread: 'Server thread', level: 'ERROR', logger: 'net.minecraft.server.level.ServerChunkCache', message: 'Failed to save chunk [12, -7]' },
    { time: at(3), thread: 'Netty Epoll Server IO #1', level: 'INFO', logger: 'net.minecraft.server.network.ServerGamePacketListenerImpl', message: 'Alex lost connection: Disconnected' },
    { time: at(1), thread: 'Server thread', level: 'DEBUG', logger: 'net.minecraft.server.MinecraftServer', message: 'Saving chunks for level ServerLevel[world]' },
  ];
}

// --- java.time.format-like date formatting (the part log4j's %d understands) -------------------------------------

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const pad = (n: number, w: number) => String(n).padStart(w, '0');

/** `tzMinutes` = offset of the log's time zone from UTC (the JVM default zone in the real mod). */
export function formatDate(date: Date, pattern: string, tzMinutes: number): string {
  const d = new Date(date.getTime() + tzMinutes * 60_000);
  const named: Record<string, string> = { ISO8601: 'yyyy-MM-dd HH:mm:ss,SSS', ABSOLUTE: 'HH:mm:ss,SSS', DATE: 'dd MMM yyyy HH:mm:ss,SSS', COMPACT: 'yyyyMMddHHmmssSSS', DEFAULT: 'yyyy-MM-dd HH:mm:ss,SSS' };
  const p = named[pattern] ?? pattern;
  let out = '';
  for (let i = 0; i < p.length; ) {
    const c = p[i];
    if (c === "'") {
      const end = p.indexOf("'", i + 1);
      if (end === i + 1) { out += "'"; i += 2; continue; }
      const stop = end === -1 ? p.length : end;
      out += p.slice(i + 1, stop);
      i = stop + 1;
      continue;
    }
    if (!/[A-Za-z]/.test(c)) { out += c; i++; continue; }
    let j = i;
    while (p[j] === c) j++;
    const n = j - i;
    const h12 = d.getUTCHours() % 12 || 12;
    switch (c) {
      case 'y': case 'Y': out += n === 2 ? pad(d.getUTCFullYear() % 100, 2) : pad(d.getUTCFullYear(), n); break;
      case 'M': out += n >= 4 ? MONTHS[d.getUTCMonth()] : n === 3 ? MONTHS[d.getUTCMonth()].slice(0, 3) : pad(d.getUTCMonth() + 1, n); break;
      case 'd': out += pad(d.getUTCDate(), n); break;
      case 'H': out += pad(d.getUTCHours(), n); break;
      case 'h': out += pad(h12, n); break;
      case 'm': out += pad(d.getUTCMinutes(), n); break;
      case 's': out += pad(d.getUTCSeconds(), n); break;
      case 'S': out += pad(d.getUTCMilliseconds(), 3).slice(0, n).padEnd(n, '0'); break;
      case 'a': out += d.getUTCHours() < 12 ? 'AM' : 'PM'; break;
      case 'E': out += n >= 4 ? DAYS[d.getUTCDay()] : DAYS[d.getUTCDay()].slice(0, 3); break;
      case 'Z': { const s = tzMinutes < 0 ? '-' : '+'; const a = Math.abs(tzMinutes); out += `${s}${pad(Math.floor(a / 60), 2)}${pad(a % 60, 2)}`; break; }
      default: out += p.slice(i, j);
    }
    i = j;
  }
  return out;
}

// --- pattern layout ------------------------------------------------------------------------------------------------

export interface PatternResult {
  text: string;
  /** Conversion specifiers the preview cannot evaluate (shown as `?`). */
  unsupported: string[];
}

function abbreviateLogger(name: string, precision: number | null): string {
  if (precision === null || precision <= 0) return name;
  const parts = name.split('.');
  return parts.slice(-precision).join('.');
}

/** Formats one event with a (subset of a) log4j2 pattern. */
export function formatLogEvent(pattern: string, ev: LogEvent, tzMinutes: number): PatternResult {
  const unsupported: string[] = [];
  let out = '';
  for (let i = 0; i < pattern.length; ) {
    if (pattern[i] !== '%') { out += pattern[i++]; continue; }
    const m = /^%(-)?(\d+)?(?:\.(-)?(\d+))?([A-Za-z]+|%)(?:\{([^}]*)\})?/.exec(pattern.slice(i));
    if (!m) { out += pattern[i++]; continue; }
    i += m[0].length;
    const [, left, minRaw, maxFromEnd, maxRaw, name, option] = m;
    let value: string | null;
    switch (name) {
      case '%': value = '%'; break;
      case 'n': value = '\n'; break;
      case 'd': case 'date': value = formatDate(ev.time, option ?? 'DEFAULT', tzMinutes); break;
      case 't': case 'tn': case 'thread': case 'threadName': value = ev.thread; break;
      case 'p': case 'level': value = ev.level; break;
      case 'c': case 'lo': case 'logger': value = abbreviateLogger(ev.logger, option && /^\d+$/.test(option) ? Number(option) : null); break;
      case 'm': case 'msg': case 'message': value = ev.message; break;
      case 'r': case 'relative': value = '0'; break;
      case 'X': case 'mdc': case 'MDC': case 'x': case 'NDC': case 'marker': value = ''; break;
      default: value = null;
    }
    if (value === null) {
      unsupported.push(`%${name}`);
      value = '?';
    }
    if (name !== 'n' && name !== '%') {
      const max = maxRaw ? Number(maxRaw) : null;
      if (max !== null && value.length > max) value = maxFromEnd ? value.slice(0, max) : value.slice(value.length - max);
      const min = minRaw ? Number(minRaw) : 0;
      if (value.length < min) value = left ? value.padEnd(min) : value.padStart(min);
    }
    out += value;
  }
  return { text: out, unsupported };
}

export interface LogPreview {
  /** Content of the Discord message, including the ```cmd wrapper. */
  message: string;
  unsupported: string[];
  /** Number of sample events that pass the level filter. */
  shown: number;
  truncated: boolean;
  endsWithNewline: boolean;
}

/** ServerLogsRetranslator: every event is appended with "\n", the batch is wrapped in a code block (2000 character cap). */
export function previewServerLogs(pattern: string, level: string, events: LogEvent[], tzMinutes: number): LogPreview {
  const unsupported = new Set<string>();
  const parts: string[] = [];
  for (const ev of events) {
    if (!levelPasses(level, ev.level)) continue;
    const r = formatLogEvent(pattern, ev, tzMinutes);
    r.unsupported.forEach((u) => unsupported.add(u));
    parts.push(r.text + '\n');
  }
  let logs = parts.join('');
  const truncated = logs.length > 2000;
  if (truncated) logs = logs.substring(0, 1990) + '. . .';
  return {
    message: logs ? '```cmd\n' + logs + '\n```' : '',
    unsupported: [...unsupported],
    shown: parts.length,
    truncated,
    endsWithNewline: /%n\s*$/.test(pattern),
  };
}

// --- command log -----------------------------------------------------------------------------------------------------

export type CommandLogReason = 'disabled' | 'console' | 'level' | 'ignored' | 'empty' | 'logged';

export interface CommandLogDecision {
  logged: boolean;
  reason: CommandLogReason;
  /** "/command args" as sent to Discord */
  display: string;
  root: string;
}

/** MinecraftEvents.handleCommandExecution */
export function commandLogDecision(opts: {
  enabled: boolean;
  minLevel: number;
  ignored: string[];
  playerLevel: number;
  command: string;
  isPlayer?: boolean;
}): CommandLogDecision {
  const trimmed = opts.command.startsWith('/') ? opts.command.slice(1) : opts.command;
  const space = trimmed.indexOf(' ');
  const root = (space === -1 ? trimmed : trimmed.slice(0, space)).toLowerCase();
  const display = '/' + trimmed;
  const make = (logged: boolean, reason: CommandLogReason): CommandLogDecision => ({ logged, reason, display, root });

  if (!opts.enabled) return make(false, 'disabled');
  if (opts.isPlayer === false) return make(false, 'console');
  const required = Math.max(0, Math.min(4, opts.minLevel));
  if (opts.playerLevel < required) return make(false, 'level');
  const ignored = new Set(opts.ignored.map((s) => s.trim().toLowerCase()).filter(Boolean));
  if (root === '' || ignored.has(root)) return make(false, root === '' ? 'empty' : 'ignored');
  return make(true, 'logged');
}
