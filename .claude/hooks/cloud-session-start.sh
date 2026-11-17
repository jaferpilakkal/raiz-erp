#!/bin/bash
# Cloud sessions only (claude.ai/code, the Claude app; .claude/settings.json checks CLAUDE_CODE_REMOTE).
# A local session gets these from the owner's plugins and hooks; a cloud session gets them from the repo (ADR-016).
cd "$CLAUDE_PROJECT_DIR" || exit 0

# Dependencies, and core.hooksPath through the prepare script, so the pre-commit and pre-push hooks run here too.
pnpm install --frozen-lockfile >/tmp/pnpm-install.log 2>&1 || echo "pnpm install failed: see /tmp/pnpm-install.log"

# The cloud VM ships dockerd but does not start it; the local Supabase stack needs it.
if ! docker info >/dev/null 2>&1; then
  setsid nohup dockerd >/tmp/dockerd.log 2>&1 </dev/null &
  for _ in $(seq 30); do docker info >/dev/null 2>&1 && break; sleep 1; done
  docker info >/dev/null 2>&1 || echo "Docker did not start: see /tmp/dockerd.log"
fi

echo "<EXTREMELY_IMPORTANT>"
echo "You have superpowers. Below is your using-superpowers skill; use the Skill tool for the others."
echo "Here they are project skills without the 'superpowers:' prefix (brainstorming, writing-plans, ...)."
cat .claude/skills/using-superpowers/SKILL.md
echo "</EXTREMELY_IMPORTANT>"
echo
echo "Ponytail mode is active (level: full). Follow these rules on every task:"
cat .claude/skills/ponytail/SKILL.md
