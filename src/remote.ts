import { readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * Whether Remote Control is connected for this session.
 *
 * The status line JSON has no field for it, but Claude Code keeps a registry file per
 * running session in `~/.claude/sessions/<pid>.json` and sets `bridgeSessionId` there
 * while Remote Control is connected (it clears it on disconnect). This is undocumented,
 * so any failure just means "not connected".
 */
export function readRemoteControl(sessionId: string | undefined, dir = defaultDir()): boolean {
  if (!sessionId) return false;
  let files: string[];
  try {
    files = readdirSync(dir).filter((f) => f.endsWith(".json"));
  } catch {
    return false;
  }
  for (const file of files) {
    try {
      const entry = JSON.parse(readFileSync(join(dir, file), "utf8")) as {
        sessionId?: unknown;
        bridgeSessionId?: unknown;
      };
      if (entry.sessionId === sessionId) return isBridgeId(entry.bridgeSessionId);
    } catch {
      // A file mid-write or from another version: skip it.
    }
  }
  return false;
}

function isBridgeId(v: unknown): boolean {
  return typeof v === "string" && v.length > 0;
}

function defaultDir(): string {
  const config = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");
  return join(config, "sessions");
}
