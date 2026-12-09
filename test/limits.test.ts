import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { saveLimits } from "../src/limits.ts";

const NOW = 1_000_000;
let dir: string;
let file: string;
const read = () => JSON.parse(readFileSync(file, "utf8"));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "claude-hud-limits-"));
  file = join(dir, "sub", "limits.json");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("saveLimits", () => {
  test("saves at and the windows from the input", () => {
    saveLimits({ five_hour: { used_percentage: 42, resets_at: NOW + 3600 } }, NOW, file);
    expect(read()).toEqual({ at: NOW, five_hour: { used_percentage: 42, resets_at: NOW + 3600 } });
  });

  test("undefined writes nothing", () => {
    saveLimits(undefined, NOW, file);
    expect(existsSync(file)).toBe(false);
  });

  test("same window with a lower percentage keeps the saved one", () => {
    saveLimits({ five_hour: { used_percentage: 50, resets_at: NOW + 3600 } }, NOW, file);
    saveLimits({ five_hour: { used_percentage: 30, resets_at: NOW + 3630 } }, NOW + 10, file);
    expect(read()).toEqual({ at: NOW + 10, five_hour: { used_percentage: 50, resets_at: NOW + 3600 } });
  });

  test("a later window replaces the old one; a window absent from the input stays", () => {
    saveLimits(
      {
        five_hour: { used_percentage: 90, resets_at: NOW + 600 },
        seven_day: { used_percentage: 20, resets_at: NOW + 86_400 },
      },
      NOW,
      file,
    );
    saveLimits({ five_hour: { used_percentage: 5, resets_at: NOW + 18_000 } }, NOW + 10, file);
    expect(read()).toEqual({
      at: NOW + 10,
      five_hour: { used_percentage: 5, resets_at: NOW + 18_000 },
      seven_day: { used_percentage: 20, resets_at: NOW + 86_400 },
    });
  });

  test("an earlier window does not replace the saved one", () => {
    saveLimits({ five_hour: { used_percentage: 5, resets_at: NOW + 18_000 } }, NOW, file);
    saveLimits({ five_hour: { used_percentage: 90, resets_at: NOW + 600 } }, NOW + 10, file);
    expect(read().five_hour).toEqual({ used_percentage: 5, resets_at: NOW + 18_000 });
  });

  test("an expired saved window gives way to the new one", () => {
    saveLimits({ five_hour: { used_percentage: 90, resets_at: NOW + 60 } }, NOW, file);
    saveLimits({ five_hour: { used_percentage: 1, resets_at: NOW } }, NOW + 120, file);
    expect(read().five_hour).toEqual({ used_percentage: 1, resets_at: NOW });
  });

  test("a broken file is replaced", () => {
    saveLimits({ five_hour: { used_percentage: 1, resets_at: NOW + 60 } }, NOW, file);
    writeFileSync(file, "{not json");
    saveLimits({ seven_day: { used_percentage: 7, resets_at: NOW + 86_400 } }, NOW, file);
    expect(read()).toEqual({ at: NOW, seven_day: { used_percentage: 7, resets_at: NOW + 86_400 } });
  });
});
