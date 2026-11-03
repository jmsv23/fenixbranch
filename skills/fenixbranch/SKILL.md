---
name: fenixbranch
description: Manage local PostgreSQL branches with FenixBranch by jmfenixdev, get their connection strings, and pair a git worktree with its own isolated copy-on-write Postgres branch. Use when working on a feature that needs an isolated database, when setting up a git worktree that should have its own DB, or when you need a throwaway Postgres branched from main.
---

# FenixBranch

By [jmfenixdev — Manuel Santibáñez](https://manuelsantibanez.online).

FenixBranch provides isolated, copy-on-write Postgres branches using the real Neon
storage engine on the local machine, via the
`fenixbranch` CLI talking to a local control-plane API. Each branch is a real Postgres
you can connect to; branches share storage copy-on-write, so cutting one is fast and
cheap and writes on a branch never affect `main` or sibling branches.

## Prerequisites

The stack must be running. If commands fail, run `fenixbranch doctor` and follow the fixes.
First-time setup: `./scripts/setup.sh` (prints the `fenixbranch` alias to add to your shell).

```
alias fenixbranch="bun run /ABSOLUTE/PATH/fenixbranch/cli/src/fenixbranch.ts"
```

## Command surface

```
fenixbranch init <project> [--from-dump <path.sql>] [--from-url <postgres-url>]
fenixbranch branch <project> <branch>     # cut <branch> from <project>'s main
fenixbranch ls [project]                  # list projects, or a project's branches
fenixbranch url <project> <branch>        # print connection strings for a branch
fenixbranch stop <project> <branch>       # stop a branch's compute (keeps data)
fenixbranch start <project> <branch>      # restart a stopped branch
fenixbranch rm <project> [branch]         # delete a branch, or the whole project
fenixbranch doctor                        # diagnose environment problems
```

- `init` provisions the project's `main` branch. `--from-dump` loads a `.sql` file;
  `--from-url` clones an existing Postgres. With neither, `main` starts empty.
- Branches are always cut from `main` (one level of nesting).

## Reading the two connection strings

Every branch exposes **two** URLs (both use role/password `postgres`/`postgres`):

- **direct** — `postgres://postgres:postgres@localhost:<port>/postgres`
  A host-published port straight to that branch's Postgres. Use it for applications
  running on the host. Inside containers, `localhost` points to that container.
- **primary (SNI)** — `postgres://postgres:postgres@ep-<project>-<branch>.<domain>:<proxyPort>/postgres?sslmode=require`
  Routed by hostname (SNI) through the shared proxy port. Requires the base domain to
  resolve to 127.0.0.1 locally (see `fenixbranch doctor`); prefer the direct URL if unsure.

Get them with `fenixbranch url <project> <branch>` or `fenixbranch ls <project>`.

For containerized applications such as Docksal, attach the application service to
`fenixbranch-net` and use `<endpoint-id>:55433` with the same credentials.
The full Docksal workflow still needs end-to-end verification.

## Git worktree pairing recipe

Give each git worktree its own database branch. This example assumes the application
runs on the host:

```bash
# create an isolated worktree + a matching DB branch
git worktree add ../wt-feature-x -b feature-x
fenixbranch branch myapp feature-x
# capture the direct URL and write it into the worktree's .env
URL=$(fenixbranch url myapp feature-x | awk '/direct:/ {print $2}')
echo "DATABASE_URL=$URL" >> ../wt-feature-x/.env
```

When you're done with the worktree, tear both down:

```bash
git worktree remove ../wt-feature-x
fenixbranch rm myapp feature-x
```

## Troubleshooting

- Any command errors, "unreachable", or connection failures → run `fenixbranch doctor`
  and apply the printed fixes (Docker not running, missing images, port in use,
  missing/expired cert, control plane down, base-domain DNS).
- SNI URL won't connect but direct URL works → local `*.<domain>` DNS isn't set up;
  use the direct URL or configure wildcard DNS with dnsmasq. `/etc/hosts` does not
  support wildcard entries.
