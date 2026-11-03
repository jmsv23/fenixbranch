---
title: Troubleshooting
description: Start with fenixbranch doctor, then fix the common issues.
---

## Start with `fenixbranch doctor`

Whatever the problem, run this first:

```bash
fenixbranch doctor
```

`doctor` checks:

- Docker is running,
- the pinned images are present,
- the proxy port is free,
- the TLS cert is present and not expired,
- the control-plane API is healthy, and
- the base domain resolves via DNS.

## Common issues

### 1. Proxy port 5432 already in use

A local Postgres (or another service) may already hold port `5432`. Set
`NEON_PROXY_PORT` to a free port in `.env` and re-run setup.

### 2. SNI / primary URL won't connect, but the direct URL works

`*.<NEON_BASE_DOMAIN>` does not resolve locally. Either add a wildcard entry to
`/etc/hosts`, or run dnsmasq with:

```
address=/<NEON_BASE_DOMAIN>/127.0.0.1
```

The **direct URL always works** regardless of DNS — use it if unsure.

### 3. Images missing

`docker pull` the pinned tags. `doctor` prints the exact command to run.

### 4. Control plane unreachable

Bring the stack up and check its logs:

```bash
docker compose up -d
docker compose logs controlplane
```
