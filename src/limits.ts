import { mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { RateWindow, StatusInput } from "./types.ts";

type Limits = NonNullable<StatusInput["rate_limits"]>;
interface SessionEntry {
  /** Auto-compact window in tokens (see compactWindow). */
  window: number;
  /** Epoch seconds. */
  at: number;
}
interface Saved extends Limits {
  at: number;
  sessions?: Record<string, SessionEntry>;
}

export interface SaveOptions {
  file?: string;
  /** This session's auto-compact window; omit when it is unknown. */
  session?: { id: string; window: number };
  /** Claude Code's live-session registry (`<pid>.json` with `sessionId`). */
  sessionsDir?: string;
}

/**
 * Claude Code gives claude.ai rate limits only to the status line, so save them for other
 * tools (Herdr's nr-context panel), together with each live session's auto-compact window.
 * One file per machine, rewritten atomically:
 * `{"at", "five_hour"?, "seven_day"?, "sessions"?: {"<id>": {"window", "at"}}}`.
 * Every session writes the limits of its own last reply, so per window keep whichever is
 * further on — an idle session must not put old numbers back. Sessions no longer in the
 * registry are dropped on each write.
 */
export function saveLimits(limits: Limits | undefined, now: number, opts: SaveOptions = {}): void {
  const { session } = opts;
  if (!limits && !session) return;
  const file = opts.file ?? defaultFile();
  let old: Partial<Saved> = {};
  try {
    old = JSON.parse(readFileSync(file, "utf8")) ?? {};
  } catch {}

  const out: Saved = { at: now };
  const five = further(limits?.five_hour, old.five_hour, now);
  const seven = further(limits?.seven_day, old.seven_day, now);
  if (five) out.five_hour = five;
  if (seven) out.seven_day = seven;

  const sessions: Record<string, SessionEntry> =
    old.sessions && typeof old.sessions === "object" ? { ...old.sessions } : {};
  if (session) sessions[session.id] = { window: session.window, at: now };
  const live = liveSessions(opts.sessionsDir ?? join(homedir(), ".claude", "sessions"));
  if (live) {
    for (const id of Object.keys(sessions)) {
      // The writing session stays even if the registry hasn't listed it yet.
      if (!live.has(id) && id !== session?.id) delete sessions[id];
    }
  }
  if (Object.keys(sessions).length) out.sessions = sessions;

  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}`;
  writeFileSync(tmp, JSON.stringify(out));
  renameSync(tmp, file);
}

/** Session ids from the registry, or undefined when it can't be read (then nothing is pruned). */
function liveSessions(dir: string): Set<string> | undefined {
  let names: string[];
  try {
    names = readdirSync(dir).filter((n) => n.endsWith(".json"));
  } catch {
    return undefined;
  }
  const ids = new Set<string>();
  for (const name of names) {
    try {
      const id = JSON.parse(readFileSync(join(dir, name), "utf8"))?.sessionId;
      if (typeof id === "string") ids.add(id);
    } catch {}
  }
  return ids;
}

/**
 * Saved window missing or already reset → new; new missing → saved; reset times more than
 * 60 s apart → the later window; otherwise the same window → the higher (or equal) usage.
 */
function further(next: RateWindow | undefined, was: RateWindow | undefined, now: number) {
  if (!was || (was.resets_at ?? 0) <= now) return next;
  if (!next) return was;
  const a = next.resets_at ?? 0;
  const b = was.resets_at ?? 0;
  if (a > b + 60) return next;
  if (a < b - 60) return was;
  return (next.used_percentage ?? 0) >= (was.used_percentage ?? 0) ? next : was;
}

function defaultFile(): string {
  return join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "claude-hud", "limits.json");
}
