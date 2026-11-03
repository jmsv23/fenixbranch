---
title: CLI Reference
description: Every fenixbranch command, its purpose, and an example.
---

The `fenixbranch` CLI talks to the local control-plane API.

## Environment

| Variable       | Default                   | Meaning                              |
| -------------- | ------------------------- | ------------------------------------ |
| `NEON_API_URL` | `http://127.0.0.1:4000`   | Control-plane API base URL.          |

## Commands

### `init`

```
fenixbranch init <project> [--from-dump <path.sql>] [--from-url <postgres-url>]
```

Create a project and provision its `main` branch. `--from-dump` loads a `.sql`
file; `--from-url` clones an existing Postgres. With neither, `main` starts empty.

```bash
fenixbranch init myapp
fenixbranch init myapp --from-dump ./dump.sql
fenixbranch init myapp --from-url postgres://user:pass@host:5432/db
```

### `branch`

```
fenixbranch branch <project> <branch>
```

Cut `<branch>` from `<project>`'s `main`.

```bash
fenixbranch branch myapp feature-x
```

### `ls`

```
fenixbranch ls [project]
```

List all projects, or the branches of a given project.

```bash
fenixbranch ls
fenixbranch ls myapp
```

### `url`

```
fenixbranch url <project> <branch>
```

Print the connection strings for a branch.

```bash
fenixbranch url myapp feature-x
```

### `stop`

```
fenixbranch stop <project> <branch>
```

Stop a branch's compute container (data is preserved).

```bash
fenixbranch stop myapp feature-x
```

### `start`

```
fenixbranch start <project> <branch>
```

Restart a stopped branch.

```bash
fenixbranch start myapp feature-x
```

### `rm`

```
fenixbranch rm <project> [branch]
```

Delete a single branch, or the whole project if no branch is given.

```bash
fenixbranch rm myapp feature-x   # delete one branch
fenixbranch rm myapp             # delete the whole project
```

### `doctor`

```
fenixbranch doctor
```

Diagnose environment problems. See [Troubleshooting](/troubleshooting/).

```bash
fenixbranch doctor
```

## Connection strings

Every branch exposes **two** connection strings, both using role/password
`postgres`/`postgres`:

- **direct** — `postgres://postgres:postgres@localhost:<port>/postgres`

  A host-published port straight to the branch's Postgres. Always works locally;
  use this for `DATABASE_URL`.

- **primary (SNI)** — `postgres://postgres:postgres@ep-<project>-<branch>.<domain>:<proxyPort>/postgres?sslmode=require`

  Routed by hostname through the shared proxy port. Needs local wildcard DNS for
  the base domain (see [Troubleshooting](/troubleshooting/)).
