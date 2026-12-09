# claude-hud

A custom status line (HUD) for Claude Code CLI, written in TypeScript and run with Bun.

```
Opus 5.5 ✻ think medium ✎ Explanatory · ⇄ rc · NuclleaR/claude-hud/src · ⧉ cache-hud ← main · +1 dir ·  main ↑1 +2 ~1 ?3 · PR #42 ● · +156 −23
Context ●●●●●○○○○○ 49% (196k/400k) │ $1.23 · ⏱️ 12m34s │ ●●●●○○○○○○ 42% (2h 15m / 5h) │ ●○○○○○○○○○ 6% (6d 3h / 7d) │ cache ● 93% (3m / 5m) · 1 miss
```

- **Line 1:** model, `✻ think` when extended thinking is on, effort, output style (hidden when `default`), `⇄ rc` while
  Remote Control is connected, repo `owner/name` (or folder) and subdirectory,
  worktree and the branch it came from, extra `--add-dir` directories, git branch, ahead/behind, staged/modified/untracked/conflicted counts,
  open PR/MR for the branch (clickable; ✓ approved, ✗ changes requested, ● pending, `draft`), lines added and removed.
- **Line 2:** dot progress bars (`●○`): context fill, session cost and duration, then the
  claude.ai 5-hour and 7-day usage limits with time left until reset, then the prompt cache: hit ratio and time
  left before it goes cold (yellow under a minute), or `○ cold`. Limits are gray below 50 %, yellow up to 80 %, red above.

### Rate limits file

Claude Code passes the claude.ai limits only to the status line, so on every call the HUD also writes them to
`${XDG_CACHE_HOME:-~/.cache}/claude-hud/limits.json` for other tools (Herdr's Context panel reads it). One file per
machine, rewritten atomically: `{"at": <epoch s>, "five_hour": {"used_percentage": n, "resets_at": <epoch s>},
"seven_day": {...}}`, each window optional. Every session writes the limits of its own last reply, so each window keeps
whichever is further on: a later reset time wins, the same window keeps the higher percentage, an expired one gives way,
and a window missing from the input stays. It also keeps `"sessions": {"<session_id>": {"window": n, "at": <epoch s>}}`,
each live session's auto-compact window in tokens: a session updates only its own entry, once its window can be told
(from 5 % used), and sessions no longer in `~/.claude/sessions/*.json` are dropped on each write. Nothing is written
when there is neither, and `bun run demo` (which sets `CLAUDE_HUD_NOW`) never writes it.

### Context health

Since Claude Code 2.1.336 the percentage counts against the **auto-compact window** (about 400K on most 1M models,
set with `/autocompact`), so 100 % is where auto-compact fires. The HUD derives that window from the token count and
shows it as the denominator: `49% (196k/400k)`.

| Threshold | Colour | Extra |
|-----------|--------|-------|
| <60 %     | green  | — |
| 60–75 %   | yellow | — |
| >75 %     | red    | token breakdown `[in · cache read · write · out]` |
| >85 %     | red    | breakdown + `⚠ COMPACT` |

## Install / update

Needs `git` and [Bun](https://bun.sh).

```sh
curl -fsSL https://raw.githubusercontent.com/NuclleaR/claude-hud/main/install.sh | bash
```

This clones into `~/.claude/claude-hud` (or fast-forwards an existing clone) and sets `statusLine` in
`~/.claude/settings.json`, keeping a `.bak` of the old file. Run it again to update. From a clone, `./install.sh` uses
that clone in place. `CLAUDE_HUD_DIR` and `CLAUDE_CONFIG_DIR` override the paths.

Manual setup, in `~/.claude/settings.json`:

```json
"statusLine": {
  "type": "command",
  "command": "bun /absolute/path/to/claude-hud/src/index.ts",
  "padding": 0
}
```

## Development

```sh
bun run demo       # render fixtures/sample.json
bun test
bun run typecheck
```

Rows longer than the terminal (`COLUMNS`, which Claude Code sets for the command) wrap between segments, never
inside a bar or link. Try `COLUMNS=80 bun run demo`.

Claude Code passes session state as JSON on stdin; the schema is documented at
<https://code.claude.com/docs/en/statusline>. Set `NO_COLOR=1` to disable ANSI colours.

Remote Control is not in that JSON. The HUD finds its session in `~/.claude/sessions/<pid>.json` (by `session_id`)
and shows `⇄ rc` while that entry has a `bridgeSessionId`. This file is undocumented and may change between versions;
if it does, the badge just disappears.
