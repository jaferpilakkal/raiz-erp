# Skills for cloud sessions

Copies of the skills `docs/workflow.md` names that a cloud session (claude.ai/code and the Claude app) would not
otherwise have: a cloud session loads skills from the repo and from the owner's account-level plugins, not from
`~/.claude/skills` (ADR-016). The superpowers skills are not copied here: the owner's account-level superpowers
plugin loads them in cloud sessions too, with the `superpowers:` prefix, as locally (checked 17 Nov 2026). Locally the
owner's plugins load as before, and a personal skill with the same name wins over the copy here.

| Skills | Source | Version | Licence |
|---|---|---|---|
| ponytail, ponytail-review | github.com/DietrichGebert/ponytail | 5.3.3 | MIT, `ponytail/LICENSE` |
| vercel-react-best-practices | github.com/vercel-labs/agent-skills | 1.0.0 | MIT (front matter of its `SKILL.md`) |
| frontend-design | anthropics/claude-plugins-official | 1.1.1 | Apache-2.0, `frontend-design/LICENSE.txt` |

Do not change these files here. To update one, copy the folder again from the installed plugin or `~/.claude/skills`
and change the version in this table.
