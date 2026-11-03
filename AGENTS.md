# AGENTS.md

## Project

Local Neon-style ephemeral PostgreSQL branching environment. Gives developers instant, copy-on-write DB branches on a single machine via Docker containers. **No implementation code yet** — repo currently contains design specs and a proposal only.

## Key decisions (locked)

- **Engine:** Real Neon storage (Pageserver, Safekeeper, Storage Broker) via official Docker images
- **Compute:** Stateless Neon compute nodes (`neondatabase/compute-node-v16`), one container per branch
- **Control plane:** TypeScript on Bun, containerized API daemon + `fenixbranch` CLI, metadata in `bun:sqlite`
- **Routing:** Traefik TLS SNI routing on configurable port (default 5432) + per-branch direct host port fallback
- **Hostname:** Configurable `.localhost` subdomain via `NEON_BASE_DOMAIN` (default `jmfenix.localhost`)
- **Seeding:** Empty by default; `--from-dump` and `--from-url` via throwaway `postgres:16` container
- **Branching:** One level only (branches from `main` only)
- **Docs:** Starlight (`@astrojs/starlight`) docs site in-repo; `README.md` is a concise pointer

## Directory layout

- `docs/superpowers/specs/` — design specifications
- `noen-like-db.md` — original proposal document

## Conventions

- Prioritize DX ("clone → build → start") then reliability
- No host dependencies for psql/pg_dump — everything runs in containers
- Control plane API is local-only (loopback), no auth in v1
- Neon proxy is explicitly deferred to Phase 2

## Rules

- No commits: avoid commits this will be a manual process every time, this allow the developer to review and test before commit any change in the repo.
