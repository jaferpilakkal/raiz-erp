# Skills for cloud sessions

Copies of the skills `docs/workflow.md` names, committed so that cloud sessions (claude.ai/code and the Claude app)
have them: a cloud session loads skills from the repo, not from plugins or `~/.claude/skills` (ADR-016). Locally the
owner's plugins load as before; a personal skill with the same name wins over the copy here, and the plugin's
`superpowers:…` skills sit next to these unprefixed ones.

| Skills | Source | Version | Licence |
|---|---|---|---|
| using-superpowers, brainstorming, writing-plans, executing-plans, subagent-driven-development, test-driven-development, systematic-debugging, verification-before-completion, requesting-code-review, receiving-code-review | github.com/obra/superpowers | 7.0.2 | MIT, `LICENSE-superpowers` |
| ponytail, ponytail-review | github.com/DietrichGebert/ponytail | 5.3.3 | MIT, `ponytail/LICENSE` |
| vercel-react-best-practices | github.com/vercel-labs/agent-skills | 1.0.0 | MIT (front matter of its `SKILL.md`) |
| frontend-design | anthropics/claude-plugins-official | 1.1.1 | Apache-2.0, `frontend-design/LICENSE.txt` |

Do not change these files here. To update one, copy the folder again from the installed plugin or `~/.claude/skills`
and change the version in this table.
