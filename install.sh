#!/usr/bin/env bash
# Install or update claude-hud and point Claude Code's status line at it.
#
#   curl -fsSL https://raw.githubusercontent.com/NuclleaR/claude-hud/main/install.sh | bash
#   ./install.sh            # from a clone: use this clone in place
#
# Run it again to update. Environment:
#   CLAUDE_HUD_DIR     where to clone (default ~/.claude/claude-hud); ignored when run from a clone
#   CLAUDE_HUD_REPO    git URL to clone (default the GitHub repo)
#   CLAUDE_CONFIG_DIR  Claude Code config dir (default ~/.claude)
set -euo pipefail

REPO="${CLAUDE_HUD_REPO:-https://github.com/NuclleaR/claude-hud.git}"
CONFIG_DIR="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
SETTINGS="$CONFIG_DIR/settings.json"

say() { printf '\033[1;34m›\033[0m %s\n' "$*"; }
die() { printf '\033[1;31m✗\033[0m %s\n' "$*" >&2; exit 1; }

command -v git >/dev/null || die "git not found"
BUN="$(command -v bun || true)"
[ -n "$BUN" ] || die "bun not found; install it first: curl -fsSL https://bun.sh/install | bash"

# Run from a clone (./install.sh) → use it in place. Piped through bash → clone or update.
SCRIPT_DIR=""
if [ -n "${BASH_SOURCE[0]:-}" ] && [ -f "${BASH_SOURCE[0]}" ]; then
  SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
fi

if [ -n "$SCRIPT_DIR" ] && [ -f "$SCRIPT_DIR/src/index.ts" ]; then
  DIR="$SCRIPT_DIR"
  say "Using the clone at $DIR"
else
  DIR="${CLAUDE_HUD_DIR:-$CONFIG_DIR/claude-hud}"
  if [ -d "$DIR/.git" ]; then
    say "Updating $DIR"
    git -C "$DIR" pull --ff-only --quiet || die "can't fast-forward $DIR; resolve it by hand"
  elif [ -e "$DIR" ]; then
    die "$DIR exists and is not a git clone; move it away or set CLAUDE_HUD_DIR"
  else
    say "Cloning into $DIR"
    git clone --quiet --depth 1 "$REPO" "$DIR"
  fi
fi

# Runtime needs no packages (Bun runs TypeScript directly); this is a smoke test that it renders.
echo '{}' | "$BUN" "$DIR/src/index.ts" >/dev/null || die "claude-hud failed to run"

say "Configuring the status line in $SETTINGS"
mkdir -p "$CONFIG_DIR"
COMMAND="$BUN $DIR/src/index.ts" SETTINGS="$SETTINGS" "$BUN" -e '
  const fs = require("node:fs");
  const path = process.env.SETTINGS;
  const command = process.env.COMMAND;
  let settings = {};
  if (fs.existsSync(path)) {
    const raw = fs.readFileSync(path, "utf8");
    try {
      settings = raw.trim() ? JSON.parse(raw) : {};
    } catch {
      console.error(`  ${path} is not plain JSON; add this by hand:`);
      console.error(JSON.stringify({ statusLine: { type: "command", command, padding: 0 } }, null, 2));
      process.exit(1);
    }
  }
  const old = settings.statusLine;
  if (old?.type === "command" && old.command === command) {
    console.log("  already set");
    process.exit(0);
  }
  if (fs.existsSync(path)) {
    fs.copyFileSync(path, path + ".bak");
    console.log(`  backup: ${path}.bak`);
  }
  if (old) console.log(`  replacing: ${JSON.stringify(old)}`);
  settings.statusLine = { type: "command", command, padding: 0 };
  fs.writeFileSync(path, JSON.stringify(settings, null, 2) + "\n");
  console.log(`  statusLine.command = ${command}`);
'

say "Done ($(git -C "$DIR" log -1 --format='%h %s')). Claude Code picks it up on the next status line refresh."
