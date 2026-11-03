---
title: Getting Started
description: Clone the repo, run the setup script, and cut your first isolated Postgres branch.
---

## Prerequisites

- Docker (running).
- [Bun](https://bun.sh) (version pinned in the repo's `.tool-versions`).

## Setup

1. **Clone the repo.**

2. **Run the setup script** from the repo root:

   ```bash
   ./scripts/setup.sh
   ```

   The script:

   - checks Docker is running,
   - creates `.env` from `.env.example`,
   - pulls the pinned images,
   - generates the TLS cert,
   - runs `bun install`,
   - runs `docker compose up -d`,
   - waits for the API to report healthy,
   - prints the `fenixbranch` alias to add to your shell.

3. **Add the printed alias** to your shell. It looks like:

   ```bash
   alias fenixbranch="bun run /ABSOLUTE/PATH/local-db-branching-env/cli/src/fenixbranch.ts"
   ```

## First branch

```bash
# create a project (provisions its "main" branch)
fenixbranch init myapp

# cut a branch from myapp's main
fenixbranch branch myapp feature-x
```

Then connect with the printed **direct URL**:

```bash
psql "postgres://postgres:postgres@localhost:<port>/postgres"
```

The direct URL always works locally — use it for `DATABASE_URL`. For the SNI
(primary) URL and DNS requirements, see the [CLI Reference](/cli-reference/) and
[Troubleshooting](/troubleshooting/).
