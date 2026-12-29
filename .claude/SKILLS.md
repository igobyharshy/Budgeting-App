# Installed skills

Skills in `.claude/skills` load automatically in Claude Code sessions on this repository. Each third-party folder keeps its license.

## Which one to use

| Job | Skill |
|---|---|
| Any screen in this app: look, layout, themes, wording | `harshy-design-system`, before the others |
| Critique, audit, polish and most other design work | `impeccable`, for example `/impeccable critique`, `/impeccable audit`, `/impeccable polish` |
| Components, color roles, type and layout rules | `material-3` |
| Avoid generic AI-looking UI | `design-taste-frontend`, `anti-ai-slop` |
| Learn which patterns AI repeats in one kind of work | `unslop` (makes many Claude calls, which use your plan or API credit) |
| Natural interface and marketing copy | `stop-slop` |
| Wrong totals and conflicting rules | `business-logic-audit` |
| Phone navigation, screens and review | `mobile-*` |
| Native Android only | `compose-agent`, `jetpack-compose-audit`, `jetpack-compose-performance`, `adaptive`, `edge-to-edge`, `navigation-3` |

When skills disagree: the product brief wins, then `harshy-design-system`, then `material-3` for component structure, tokens and accessibility, then the anti-slop skills for color, type, composition and copy. The `mobile-*` skills from Draftbit assume React Native and Expo. On a plain web app use their principles, not their code.

## Sources

| Folder | Source | Commit | License |
|---|---|---|---|
| `impeccable`, and `.claude/agents/impeccable-*` | [pbakaus/impeccable](https://github.com/pbakaus/impeccable) | `a6ee310ec2` | Apache 2.0 |
| `design-taste-frontend` | [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) | `bada7b70eb` | MIT, fonts OFL |
| `_shared`, `mobile-taste`, `mobile-nav-plan`, `mobile-design-system`, `mobile-design-review`, `mobile-redesign-screen`, `mobile-redesign-app` | [draftbit/mobile-taste-skill](https://github.com/draftbit/mobile-taste-skill) | `eb58d9896d` | MIT |
| `mobile-app-design` | [awesome-skills/mobile-app-design](https://github.com/awesome-skills/mobile-app-design) | `83e4721da7` | MIT, stated in its README |
| `material-3` | [hamen/material-3-skill](https://github.com/hamen/material-3-skill) | `14385f2bf3` | MIT |
| `compose-agent`, `jetpack-compose-audit` | [hamen/compose_skill](https://github.com/hamen/compose_skill) | `f815c31d6c` | MIT |
| `adaptive`, `edge-to-edge`, `navigation-3`, `jetpack-compose-performance` | [android/skills](https://github.com/android/skills) | `8e780adf75` | Apache 2.0 |
| `unslop` | [mshumer/unslop](https://github.com/mshumer/unslop) | `edcb62386d` | MIT |
| `anti-ai-slop` | [Vinayak-Shukla-03/anti-ai-slop](https://github.com/Vinayak-Shukla-03/anti-ai-slop) | `c414eba61f` | MIT |
| `stop-slop` | [hardikpandya/stop-slop](https://github.com/hardikpandya/stop-slop) | `8da1f03018` | MIT |
| `harshy-design-system` | Written by Harshy | | |
| `business-logic-audit` | Written for this project | | |

## Changes from upstream

- `design-taste-frontend` is the compact 2.6.0 package built with the upstream `tools/pack.mjs`. The full kit is about 120 MB.
- `unslop` bundles its script instead of cloning the repository on each use.
- `mobile-app-design` has its display name changed to match its folder.
- `material-3`, `compose-agent` and `jetpack-compose-audit` leave out plugin manifests and evals.
- `impeccable` downloads a checksum-verified program from its GitHub releases on first use. Its automatic hooks, which run after every edit, are not turned on.
