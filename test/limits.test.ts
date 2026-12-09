import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { saveLimits } from "../src/limits.ts";

const NOW = 1_000_000;
let dir: string;
let file: string;
let sessionsDir: string;
const read = () => JSON.parse(readFileSync(file, "utf8"));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "claude-hud-limits-"));
  file = join(dir, "sub", "limits.json");
  sessionsDir = join(dir, "sessions");
  mkdirSync(sessionsDir);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("saveLimits", () => {
  test("saves at and the windows from the input", () => {
    saveLimits({ five_hour: { used_percentage: 42, resets_at: NOW + 3600 } }, NOW, { file, sessionsDir });
    expect(read()).toEqual({ at: NOW, five_hour: { used_percentage: 42, resets_at: NOW + 3600 } });
  });

  test("undefined writes nothing", () => {
    saveLimits(undefined, NOW, { file, sessionsDir });
    expect(existsSync(file)).toBe(false);
  });

  test("same window with a lower percentage keeps the saved one", () => {
    saveLimits({ five_hour: { used_percentage: 50, resets_at: NOW + 3600 } }, NOW, { file, sessionsDir });
    saveLimits({ five_hour: { used_percentage: 30, resets_at: NOW + 3630 } }, NOW + 10, { file, sessionsDir });
    expect(read()).toEqual({ at: NOW + 10, five_hour: { used_percentage: 50, resets_at: NOW + 3600 } });
  });

  test("a later window replaces the old one; a window absent from the input stays", () => {
    saveLimits(
      {
        five_hour: { used_percentage: 90, resets_at: NOW + 600 },
        seven_day: { used_percentage: 20, resets_at: NOW + 86_400 },
      },
      NOW,
      { file, sessionsDir },
    );
    saveLimits({ five_hour: { used_percentage: 5, resets_at: NOW + 18_000 } }, NOW + 10, { file, sessionsDir });
    expect(read()).toEqual({
      at: NOW + 10,
      five_hour: { used_percentage: 5, resets_at: NOW + 18_000 },
      seven_day: { used_percentage: 20, resets_at: NOW + 86_400 },
    });
  });

  test("an earlier window does not replace the saved one", () => {
    saveLimits({ five_hour: { used_percentage: 5, resets_at: NOW + 18_000 } }, NOW, { file, sessionsDir });
    saveLimits({ five_hour: { used_percentage: 90, resets_at: NOW + 600 } }, NOW + 10, { file, sessionsDir });
    expect(read().five_hour).toEqual({ used_percentage: 5, resets_at: NOW + 18_000 });
  });

  test("an expired saved window gives way to the new one", () => {
    saveLimits({ five_hour: { used_percentage: 90, resets_at: NOW + 60 } }, NOW, { file, sessionsDir });
    saveLimits({ five_hour: { used_percentage: 1, resets_at: NOW } }, NOW + 120, { file, sessionsDir });
    expect(read().five_hour).toEqual({ used_percentage: 1, resets_at: NOW });
  });

  test("a broken file is replaced", () => {
    saveLimits({ five_hour: { used_percentage: 1, resets_at: NOW + 60 } }, NOW, { file, sessionsDir });
    writeFileSync(file, "{not json");
    saveLimits({ seven_day: { used_percentage: 7, resets_at: NOW + 86_400 } }, NOW, { file, sessionsDir });
    expect(read()).toEqual({ at: NOW, seven_day: { used_percentage: 7, resets_at: NOW + 86_400 } });
  });

  const register = (pid: number, sessionId: string) =>
    writeFileSync(join(sessionsDir, `${pid}.json`), JSON.stringify({ pid, sessionId }));

  test("saves this session's window without rate limits", () => {
    register(1, "a");
    saveLimits(undefined, NOW, { file, sessionsDir, session: { id: "a", window: 400_000 } });
    expect(read()).toEqual({ at: NOW, sessions: { a: { window: 400_000, at: NOW } } });
  });

  test("updates only this session and keeps the limits", () => {
    register(1, "a");
    register(2, "b");
    saveLimits({ five_hour: { used_percentage: 10, resets_at: NOW + 3600 } }, NOW, {
      file,
      sessionsDir,
      session: { id: "a", window: 400_000 },
    });
    saveLimits(undefined, NOW + 5, { file, sessionsDir, session: { id: "b", window: 1_000_000 } });
    expect(read()).toEqual({
      at: NOW + 5,
      five_hour: { used_percentage: 10, resets_at: NOW + 3600 },
      sessions: { a: { window: 400_000, at: NOW }, b: { window: 1_000_000, at: NOW + 5 } },
    });
  });

  test("drops sessions that left the registry", () => {
    register(1, "a");
    register(2, "b");
    saveLimits(undefined, NOW, { file, sessionsDir, session: { id: "a", window: 400_000 } });
    saveLimits(undefined, NOW, { file, sessionsDir, session: { id: "b", window: 400_000 } });
    rmSync(join(sessionsDir, "1.json"));
    writeFileSync(join(sessionsDir, "3.json"), "{broken");
    saveLimits({ seven_day: { used_percentage: 1, resets_at: NOW + 86_400 } }, NOW + 1, { file, sessionsDir });
    expect(read().sessions).toEqual({ b: { window: 400_000, at: NOW } });
  });

  test("without a readable registry nothing is pruned", () => {
    saveLimits(undefined, NOW, { file, sessionsDir: join(dir, "nope"), session: { id: "a", window: 400_000 } });
    saveLimits(undefined, NOW, { file, sessionsDir: join(dir, "nope"), session: { id: "b", window: 400_000 } });
    expect(Object.keys(read().sessions)).toEqual(["a", "b"]);
  });
});
