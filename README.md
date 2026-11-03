# FenixBranch

**Local Postgres branches for every worktree.**

Built by [jmfenixdev — Manuel Santibáñez](https://manuelsantibanez.online).

FenixBranch gives your features and git worktrees isolated, writable
**copy-on-write PostgreSQL branches** on your own machine. A one-command stack runs the real Neon storage engine
under `docker-compose`; a small Bun/TypeScript control plane maps projects → Neon tenants
and branches → timelines, spins up one Postgres compute per branch, and hands you a
connection string. Branch off `main` in seconds and get a real, writable database that is
completely isolated from every other branch.

## Why

- **A database per feature / PR / worktree** — no more fighting over one shared staging DB.
- **Copy-on-write storage** — branching is near-instant and space-cheap, no full-copy dumps.
- **One command, no cloud** — runs entirely on your machine; zero cloud cost or dependency.

> **Status:** Early development. Standalone testing is available; Docksal integration
> and database seeding still need fixes and end-to-end verification. PostgreSQL only.

## Quick start

Prerequisites: Docker with Docker Compose, Bun, Bash, and OpenSSL. Docker must be running.
PostgreSQL client tools run in containers; no host `psql` or `pg_dump` is needed.

From your checkout:

```bash
./scripts/setup.sh                         # pulls images, brings the stack up, prints an alias
alias fenixbranch="bun run $(pwd)/cli/src/fenixbranch.ts"
fenixbranch init myapp                        # provision a project (its 'main' branch)
fenixbranch branch myapp feature-x            # cut an isolated branch off main
fenixbranch url myapp feature-x               # -> postgres://postgres:postgres@localhost:<port>/postgres
```

For apps running on the host, use the printed **direct** URL. Containerized apps,
including Docksal projects, need Docker network configuration: their `localhost`
points inside the application container. A complete Docksal setup is not included yet.

The CLI alias works from any directory in the current shell. Save the expanded alias
in your shell configuration to keep it across sessions. Tear down
with `fenixbranch rm myapp feature-x` (branch) or `fenixbranch rm myapp` (whole project).
If anything misbehaves, run `fenixbranch doctor`.

## Documentation

The complete docs — architecture, data-path diagram, configuration reference, full CLI
reference, seeding & git-worktree guides, and troubleshooting — live in **`docs-site/`**
(Astro + Starlight). Preview locally:

```bash
cd docs-site
bun install
bun run dev
```

Other in-repo references:

- `docs/neon-contracts.md` — the pinned Neon image tag and the exact external API/spec
  contracts the control plane depends on (pageserver mgmt API, `compute_ctl` spec).
- `skills/fenixbranch/SKILL.md` — an LLM skill for creating branches and pairing them
  with git worktrees.

## Everyday commands

```bash
fenixbranch ls myapp                   # List branches and connection strings
fenixbranch stop myapp feature-x       # Stop branch compute
fenixbranch start myapp feature-x      # Restart branch compute
fenixbranch rm myapp feature-x         # Delete the branch and its data
```

Manage the shared stack from the repository directory:

```bash
docker compose stop
docker compose up -d
```

## About the creator

FenixBranch is a project by **Manuel Santibáñez**, building under **jmfenixdev**.
Visit [manuelsantibanez.online](https://manuelsantibanez.online) to learn more about me
and my work.

## License

FenixBranch's code is licensed under the [MIT License](LICENSE).
Third-party components retain their respective licenses.

The Neon engine and Dockerode use Apache-2.0; Hono uses MIT; PostgreSQL uses the
PostgreSQL License. FenixBranch's MIT license does not replace those licenses.
When redistributing third-party components, retain their required license texts,
copyright notices, and applicable NOTICE files. See the upstream licenses for
[Neon](https://github.com/neondatabase/neon/blob/main/LICENSE),
[Dockerode](https://github.com/apocas/dockerode/blob/master/LICENSE),
[Hono](https://github.com/honojs/hono/blob/main/LICENSE), and
[PostgreSQL](https://www.postgresql.org/about/licence/).

## Docker resource names

The shared Compose project is `fenixbranch`. Its service containers are named
`fenixbranch-pageserver-1`, `fenixbranch-safekeeper-1`,
`fenixbranch-storage_broker-1`, `fenixbranch-controlplane-1`, and
`fenixbranch-traefik-1`. Branch compute containers use
`fenixbranch-compute-<endpoint-id>`.

All services and branch computes join `fenixbranch-net`. Branch endpoint aliases
remain unchanged, so a container on that network can reach a branch at
`<endpoint-id>:55433`.

Compose storage volumes are `fenixbranch_pageserver-data` and
`fenixbranch_safekeeper-data`. If you previously ran the `neon-local` stack,
changing the project name creates different volumes; existing storage is not
migrated automatically. Stop the old stack before switching and migrate its
storage together with the control-plane metadata before reusing existing projects.
Existing compute containers keep their names until recreated. Do not remove old
volumes until any data you need has been migrated and verified.
