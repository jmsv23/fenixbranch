---
title: Seeding a Project
description: Load a project's main branch from a SQL dump or clone an existing database.
---

When you create a project, its `main` branch can be seeded from existing data
instead of starting empty.

## From a SQL dump

```bash
fenixbranch init myapp --from-dump ./dump.sql
```

## From an existing database

```bash
fenixbranch init myapp --from-url postgres://user:pass@host:5432/db
```

## How it works

Seeding is performed via a **throwaway `postgres:16` container** that reaches the
target over `host.docker.internal`. It loads the dump (or clones the source
database) into the project's `main` branch, then is discarded.

With neither `--from-dump` nor `--from-url`, `main` starts empty.
