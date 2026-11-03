---
title: Configuration
description: Environment variables that configure the stack, their defaults, and meaning.
---

Configuration is set in `.env` (created from `.env.example` by `./scripts/setup.sh`).

| Variable                | Default              | Meaning                                                                                             |
| ----------------------- | -------------------- | --------------------------------------------------------------------------------------------------- |
| `NEON_IMAGE_TAG`        | _(required)_         | Pinned Neon image tag; `neon` and `compute-node-v16` are kept in lockstep on this tag.              |
| `NEON_PROXY_PORT`       | `5432`               | Single Postgres SNI entry port exposed by Traefik.                                                  |
| `NEON_BASE_DOMAIN`      | `jmfenix.localhost`  | Base domain for per-branch endpoint hostnames `ep-<project>-<branch>[-<hash>].<domain>`.            |
| `NEON_DIRECT_PORT_MIN`  | `54320`              | Low end of the host direct-port range (one port per running branch).                                |
| `NEON_DIRECT_PORT_MAX`  | `54999`              | High end of the host direct-port range.                                                             |
| `NEON_API_PORT`         | `4000`               | Control-plane HTTP API port (loopback only).                                                        |

## Notes

- **`NEON_IMAGE_TAG` has no default and is required.** The `neon` and
  `compute-node-v16` images must stay in lockstep on the same pinned tag.
- **`NEON_DIRECT_PORT_MIN` / `NEON_DIRECT_PORT_MAX`** bound the host direct-port
  range — one host-published port is allocated per running branch.
- **`NEON_API_PORT`** is bound to loopback (`127.0.0.1`) only.
