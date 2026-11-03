---
title: Architecture
description: The storage plane, compute plane, routing, and control plane that make local Neon-style branching work.
---

The system is split into four cooperating planes: a **storage plane** running the
real Neon storage engine, a **compute plane** of one Postgres container per branch,
a **routing** layer, and a **control plane** that ties it all together.

## Storage plane

Runs via docker-compose using the `neondatabase/neon` image (pinned tag). Three
services:

- **`storage_broker`** — gRPC on port `50051`.
- **`pageserver`** — management HTTP on `9898`, page service on `6400`. Uses
  local-FS remote storage and runs with a junk `control_plane_api` plus
  `control_plane_emergency_mode=true`, so no separate storage controller is needed.
- **`safekeeper`** — WAL on `5454`, HTTP on `7676`.

## Compute plane

One `neondatabase/compute-node-v16` container **per branch**. Postgres listens on
`55433` inside the container and is published to the host on a per-branch direct
port.

## Routing

**Traefik v3** provides a single Postgres SNI entry port. A TCP router with TLS +
`HostSNI` routes `ep-<project>-<branch>.<domain>` to the correct compute container.
Each branch also has a **direct host-published port** for connecting without DNS.

## Control plane

Bun/TypeScript, containerized, binds its API to `127.0.0.1` only.

- **SQLite** (`bun:sqlite`) is the source of truth, mapping projects → tenants and
  branches → timelines.
- Provisioning is a **saga with compensating rollback**.
- **Health-gated**: mutating routes return `503` until the pageserver is healthy.
- **Self-healing**: boot reconciliation respawns missing computes for `ready`
  branches.

It talks to the **pageserver management API** and the **Docker daemon**.

## Data path

```mermaid
flowchart LR
    client["psql client"]

    subgraph host["127.0.0.1 (host)"]
        direct["Direct port
        (per branch)"]
        sni["Traefik SNI port
        (TLS + HostSNI)"]
    end

    subgraph computeplane["Compute plane"]
        compute["compute-node-v16
        Postgres :55433
        (one per branch)"]
    end

    subgraph storageplane["Storage plane (neondatabase/neon)"]
        pageserver["pageserver
        mgmt :9898 / pages :6400"]
        safekeeper["safekeeper
        WAL :5454"]
        broker["storage_broker :50051"]
    end

    cp["Control-plane API
    (Bun/TS, 127.0.0.1 only)"]
    docker["Docker daemon"]

    client -->|direct port| direct
    client -->|"ep-<project>-<branch>.<domain>"| sni
    direct --> compute
    sni -->|routed by hostname| compute

    compute -->|pages| pageserver
    compute -->|WAL| safekeeper
    pageserver <--> broker
    safekeeper <--> broker

    cp -->|mgmt API| pageserver
    cp -->|spawn / inspect| docker
```

**In words:**

- A `psql` client connects either to a **direct port on `127.0.0.1`** straight to
  the branch's compute Postgres, **or** to the **Traefik SNI port**, which routes by
  hostname to the right compute container.
- Each **compute** talks to the **pageserver** (pages) and the **safekeeper** (WAL).
- The **control-plane API** talks to the **pageserver management API** and the
  **Docker daemon**.
