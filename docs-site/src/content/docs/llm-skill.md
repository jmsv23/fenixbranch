---
title: LLM Skill
description: The FenixBranch agent skill by jmfenixdev for driving database branches from an AI agent.
---

FenixBranch by [jmfenixdev](https://manuelsantibanez.online) ships an agent skill at **`skills/fenixbranch/SKILL.md`**.

It lets an AI agent:

- **create, list, and delete** database branches,
- **read the connection strings** for a branch, and
- **pair git worktrees** with their own isolated databases.

The skill wraps the same `fenixbranch` command surface documented in the
[CLI Reference](/cli-reference/), so an agent can provision an isolated Postgres for
a feature, wire its direct URL into a worktree's `DATABASE_URL`, and tear it down
when finished.

See **`skills/fenixbranch/SKILL.md`** in the repo for the full skill definition.
