import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { RateWindow, StatusInput } from "./types.ts";

type Limits = NonNullable<StatusInput["rate_limits"]>;
interface Saved extends Limits {
  at: number;
}

/**
 * Claude Code gives claude.ai rate limits only to the status line, so save them for other
 * tools (Herdr's nr-context panel). One file per machine, rewritten atomically:
 * `{"at": <epoch s>, "five_hour": {...}, "seven_day": {...}}`, each window optional.
 * Every session writes the limits of its own last reply, so per window keep whichever is
 * further on — an idle session must not put old numbers back.
 */
export function saveLimits(limits: Limits | undefined, now: number, file = defaultFile()): void {
  if (!limits) return;
  let old: Partial<Saved> = {};
  try {
    old = JSON.parse(readFileSync(file, "utf8")) ?? {};
  } catch {}
  const out: Saved = { at: now };
  const five = further(limits.five_hour, old.five_hour, now);
  const seven = further(limits.seven_day, old.seven_day, now);
  if (five) out.five_hour = five;
  if (seven) out.seven_day = seven;
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}`;
  writeFileSync(tmp, JSON.stringify(out));
  renameSync(tmp, file);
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
