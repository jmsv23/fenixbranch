# Neon Contracts (pinned tag: `17411840350`)

> **This file is the single source of truth for every external Neon API/format used
> downstream (Tasks 3, 8, 9, 13). Do not guess — cite this file. Re-run the Task 2
> spike and update this file if `NEON_IMAGE_TAG` changes.**

- Images (both pulled, verified present):
  - `neondatabase/neon:17411840350` (storage plane: pageserver, safekeeper, storage_broker, storage_controller, neon_local, …) — 4.92 GB
  - `neondatabase/compute-node-v16:17411840350` (compute: `compute_ctl` + Postgres 16) — 1.15 GB
- Build provenance: all storage binaries report git commit `cfdd35c270fec1a78adb25e76d1c14d6711ea58a` (~2024-09). The reference docker-compose used below is that repo tree at that commit.
- Binary names verified in the image (all present under `/usr/local/bin`):
  `pageserver`, `safekeeper`, `storage_broker`, `storage_controller`, `neon_local`,
  `compute_ctl` (compute image), `pagectl`, `proxy`, `pg_sni_router`.

---

## ⚠️ Deviations from the plan's placeholder assumptions

The plan's skeleton in Tasks 8/9 was written speculatively. The **verified** contracts differ:

| Plan assumed | **Reality for this tag** |
|---|---|
| Tenant create: `POST /v1/tenant {new_tenant_id}` | **`PUT /v1/tenant/{tenant_id}/location_config`** with `{mode:"AttachedSingle",generation:1,tenant_conf:{}}` |
| IDs are UUIDs (`crypto.randomUUID()`) | **32 hex chars, no dashes** (`printf '%08x'×4`). Use `crypto.randomUUID().replace(/-/g,'')`. |
| Compute spec via `compute_ctl --spec-path` | **`compute_ctl -c <ComputeConfig.json>`** + required `--pgdata --connstr --compute-id`. No `--spec-path`. |
| `--config` file is the raw `ComputeSpec` | **`ComputeConfig` wrapper**: `{ "spec": <ComputeSpec>, "compute_ctl_config": {...} }` |
| Pageserver needs no control plane | Pageserver config **must** set `control_plane_api`; run with a **junk value + `control_plane_emergency_mode=true`** (no real storage_controller needed). |

Everything else in the plan holds.

---

## Pageserver management API (`:9898`)

Base URL (in-network): `http://pageserver:9898`.

- **Status / health:** `GET /v1/status` → `200 {"id": <node_id:int>}`. Used by `waitHealthy`.
- **List tenants:** `GET /v1/tenant` → `[{ "id": "<32hex>", ... }]`.
- **Create/attach tenant:** `PUT /v1/tenant/{tenant_id}/location_config`
  - Request: `{"mode":"AttachedSingle","generation":1,"tenant_conf":{}}`
  - `tenant_id` is **client-generated** 32-hex (dashless). Returns 200 on success.
  - (Note: the OpenAPI still documents `POST /v1/tenant`, but the working self-host path
    used by the reference `compute.sh` is `location_config`. Prefer `location_config`.)
- **List timelines:** `GET /v1/tenant/{tenant_id}/timeline` → `[{ "timeline_id": "<32hex>", ... }]`.
- **Create timeline:** `POST /v1/tenant/{tenant_id}/timeline/`
  - Request: `{"new_timeline_id":"<32hex>","pg_version":16}`
  - **Branch (child) timeline:** add `"ancestor_timeline_id":"<parent 32hex>"` (and optionally `"ancestor_start_lsn"`).
  - Response `201`: `TimelineInfo` object; the id is field **`timeline_id`**.
- **Delete timeline:** `DELETE /v1/tenant/{tenant_id}/timeline/{timeline_id}` (idempotent-ish; may 404 when gone).
- **Delete tenant:** `DELETE /v1/tenant/{tenant_id}` (200 on delete or already-absent).

All requests/responses are JSON. Non-2xx → throw with body text.

## Storage broker

- Command: `storage_broker --listen-addr=0.0.0.0:50051`
- Port: **50051** (gRPC). Service hostname `storage_broker`.

## Safekeeper (WAL)

- Command (verbatim from reference compose; run via `sh -c`):
  ```
  safekeeper --listen-pg=<advertise_host>:5454 \
             --listen-http=0.0.0.0:7676 \
             --id=<N> \
             --broker-endpoint=http://storage_broker:50051 \
             -D /data \
             --remote-storage="{ ... }"
  ```
- Ports: **5454** (pg/WAL protocol), **7676** (http).
- `--id` is a small integer node id. Reference runs a 3-node quorum (ids 1,2,3); a single
  safekeeper is sufficient for a local single-machine setup.
- `SAFEKEEPER_ADVERTISE_URL` must be the in-network hostname:port the compute/pageserver
  use to reach it (e.g. `safekeeper:5454`).

## Pageserver config (required to boot)

Default entrypoint: `pageserver -D /data/.neon`. It reads `/data/.neon/pageserver.toml`
and `/data/.neon/identity.toml`. **Boot fails with `control_plane_api must be set`** unless
the toml provides it. Minimal working `pageserver.toml` (from the reference compose,
with local-FS remote storage substituted for MinIO):

```toml
broker_endpoint='http://storage_broker:50051'
pg_distrib_dir='/usr/local/'
listen_pg_addr='0.0.0.0:6400'
listen_http_addr='0.0.0.0:9898'
remote_storage={ local_path='/data/remote' }        # local FS; avoids MinIO/S3
control_plane_api='http://0.0.0.0:6666'              # junk addr — no real storage controller
control_plane_emergency_mode=true                    # allow running without control plane
virtual_file_io_mode="buffered"
```

`identity.toml`:
```toml
id=1
```

- **pg/libpq page-service port: `6400`** → this is the `pageserver_connstring` port for compute.
- **mgmt http port: `9898`**.
- Reference compose uses MinIO S3 remote storage. We use `local_path` to keep it single-machine
  with no extra services. **Validate in Task 3**; fall back to a MinIO service if local_fs is rejected.

### pageserver_connstring / safekeeper_connstrings for compute

- `pageserver_connstring` = `postgresql://no_user@pageserver:6400` (libpq page service; no auth locally).
- `safekeeper_connstrings` = `["safekeeper:5454"]` (list; one entry per safekeeper).

---

## Compute (`neondatabase/compute-node-v16`)

`compute_ctl` usage (verbatim from `--help` in the image):

```
compute_ctl [OPTIONS] --pgdata <DATADIR> --connstr <DATABASE_URL> --compute-id <COMPUTE_ID>
  -c, --config <CONFIG>            # path to a ComputeConfig JSON file (spec source, file mode)
  --external-http-port <PORT>      # default 3080
  --internal-http-port <PORT>      # default 3081
  -p, --control-plane-uri <URL>    # omit → use -c file instead of a control plane
```

- **Postgres listens on 55433** (set via spec `settings` `port=55433`; reference publishes 55433).
- **File (no control-plane) mode:** provide `-c /path/config.json`; omit `--control-plane-uri`.
- `--connstr` is the DB URL `compute_ctl` uses to connect to its own Postgres after start,
  e.g. `postgresql://cloud_admin@localhost:55433/postgres`.
- `--pgdata` = a writable data dir inside the container (e.g. `/var/db/postgres/compute`).
- `--compute-id` = any unique id (we use the endpointId).

### `--config` file = `ComputeConfig` (wrapper), NOT the raw spec

```json
{
  "spec": { /* ComputeSpec, see below */ },
  "compute_ctl_config": { "jwks": { "keys": [] }, "tls": null }
}
```

### `ComputeSpec` (top-level fields we set)

Serialized field names (serde) verified from `libs/compute_api/src/spec.rs`:

```json
{
  "format_version": 1.0,
  "mode": "Primary",                                     // PascalCase enum: Primary|Replica|Static (verified against compute_ctl at runtime)
  "tenant_id": "<32hex>",
  "timeline_id": "<32hex>",
  "pageserver_connstring": "postgresql://no_user@pageserver:6400",
  "safekeeper_connstrings": ["safekeeper:5454"],
  "cluster": {
    "cluster_id": "<endpointId>",
    "name": "<endpointId>",
    "state": null,
    "roles": [ { "name": "postgres", "encrypted_password": null, "options": null } ],
    "databases": [ ],
    "settings": [
      { "name": "port",  "value": "55433", "vartype": "integer" },
      { "name": "fsync", "value": "off",   "vartype": "bool" }
    ],
    "postgresql_conf": null
  }
}
```

- Role `postgres`, db `postgres` (Postgres auto-creates the `postgres` db; leaving `databases` empty is fine, or add `{"name":"postgres","owner":"postgres","options":[]}`).
- `settings` entries are `{name, value, vartype}` where `vartype ∈ {bool, integer, string, real, enum}`.
- Local auth is trust (no password) — `encrypted_password: null`.

### Tenant/timeline lifecycle for a branch (verified flow from reference `compute.sh`)

1. Ensure tenant exists: `PUT /v1/tenant/{tenant_id}/location_config` (AttachedSingle, gen 1).
2. Create main timeline: `POST /v1/tenant/{tenant_id}/timeline/` `{new_timeline_id, pg_version:16}`.
3. Create a branch: same POST **plus** `ancestor_timeline_id` = parent (main) timeline.
4. Spawn a compute container pointed at `{tenant_id, timeline_id}` via the ComputeConfig above.

---

## Traefik SNI (Postgres) — pinned `traefik:v3.1`

- Traefik v3 supports TCP routers with TLS + `HostSNI(...)`, which terminates the Postgres
  `SSLRequest` and routes by SNI hostname. Static entrypoint `postgres` on `:5432`.
- Per-compute container labels (set by the control plane on each compute container):
  ```
  traefik.enable=true
  traefik.tcp.routers.<id>.entrypoints=postgres
  traefik.tcp.routers.<id>.rule=HostSNI(`<sniHost>`)
  traefik.tcp.routers.<id>.tls=true
  traefik.tcp.services.<id>.loadbalancer.server.port=55433
  ```
- Provider: Docker (`exposedByDefault=false`), watching network `fenixbranch-net`.
- Wildcard self-signed cert for `*.<NEON_BASE_DOMAIN>` mounted at `/tls`.

## Network / ports summary

| Component | In-network addr | Host-published |
|---|---|---|
| storage_broker | `storage_broker:50051` | — |
| pageserver mgmt | `pageserver:9898` | — (control plane reaches it in-network) |
| pageserver page svc | `pageserver:6400` | — |
| safekeeper | `safekeeper:5454` (pg), `:7676` (http) | — |
| compute (per branch) | `<endpointId>:55433` | `127.0.0.1:<directPort>` |
| Traefik | `:5432` (postgres entrypoint) | `127.0.0.1:${NEON_PROXY_PORT}:5432` |
| control-plane API | `controlplane:4000` | `127.0.0.1:${NEON_API_PORT}:4000` |
