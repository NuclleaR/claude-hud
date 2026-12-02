import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stripAnsi } from "../src/format.ts";
import { readRemoteControl } from "../src/remote.ts";
import { renderRemoteControl } from "../src/render.ts";

function sessionsDir(entries: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "hud-sessions-"));
  for (const [name, body] of Object.entries(entries)) writeFileSync(join(dir, name), body);
  return dir;
}

describe("remote control", () => {
  const dir = sessionsDir({
    "1.json": JSON.stringify({ pid: 1, sessionId: "on", bridgeSessionId: "session_01abc" }),
    "2.json": JSON.stringify({ pid: 2, sessionId: "off" }),
    "3.json": JSON.stringify({ pid: 3, sessionId: "cleared", bridgeSessionId: null }),
    "4.json": "{ half-written",
    "4.key": "not json",
  });

  test("connected only when this session's entry has a bridge id", () => {
    expect(readRemoteControl("on", dir)).toBe(true);
    expect(readRemoteControl("off", dir)).toBe(false);
    expect(readRemoteControl("cleared", dir)).toBe(false);
    expect(readRemoteControl("unknown", dir)).toBe(false);
    expect(readRemoteControl(undefined, dir)).toBe(false);
  });

  test("missing directory is not connected", () => {
    expect(readRemoteControl("on", join(dir, "nope"))).toBe(false);
  });

  test("badge", () => {
    expect(stripAnsi(renderRemoteControl(true))).toBe("⇄ rc");
    expect(renderRemoteControl(false)).toBe("");
  });
});
