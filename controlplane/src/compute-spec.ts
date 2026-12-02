import { createHash } from "node:crypto";

// Builds the Neon compute `ComputeSpec` (the `spec` half of the ComputeConfig
// that compute_ctl -c consumes). Field names/shape and the required settings
// are per docs/neon-contracts.md and the reference compute config for the
// pinned tag (17411840350) — verified by launching a real compute.

// Neon's compute writes a pg_hba.conf that requires md5 auth for external TCP
// connections (the published direct port and Traefik both arrive as non-loopback).
// A fixed local dev password is therefore baked into the `postgres` role and the
// emitted connection strings. This is a local, single-machine tool — not a secret.
// compute_ctl writes `encrypted_password` as PASSWORD 'md5<value>', so it must be
// the md5 hex of password + role name, without the "md5" prefix.
export const LOCAL_ROLE = "postgres";
export const LOCAL_PASSWORD = "postgres";
const LOCAL_PASSWORD_MD5 = createHash("md5").update(LOCAL_PASSWORD + LOCAL_ROLE).digest("hex");

export interface ComputeSpecInput {
  tenantId: string;
  timelineId: string;
  /** libpq keyword connstring to the pageserver page service, e.g. "host=pageserver port=6400". */
  pageserverConnstring: string;
  /** safekeeper "host:port" entries, e.g. ["safekeeper:5454"]. */
  safekeeperConnstrings: string[];
  endpointId?: string;
}

interface Setting {
  name: string;
  value: string;
  vartype: "bool" | "integer" | "string" | "real" | "enum";
}

export function buildComputeSpec(p: ComputeSpecInput): Record<string, unknown> {
  const name = p.endpointId ?? `${p.tenantId}-${p.timelineId}`;
  const safekeepers = p.safekeeperConnstrings.join(",");

  const settings: Setting[] = [
    { name: "fsync", value: "off", vartype: "bool" },
    { name: "wal_level", value: "logical", vartype: "enum" },
    { name: "wal_log_hints", value: "on", vartype: "bool" },
    { name: "log_connections", value: "on", vartype: "bool" },
    { name: "port", value: "55433", vartype: "integer" },
    { name: "shared_buffers", value: "1MB", vartype: "string" },
    { name: "max_connections", value: "100", vartype: "integer" },
    { name: "listen_addresses", value: "0.0.0.0", vartype: "string" },
    { name: "max_wal_senders", value: "10", vartype: "integer" },
    { name: "max_replication_slots", value: "10", vartype: "integer" },
    { name: "wal_sender_timeout", value: "5s", vartype: "string" },
    { name: "wal_keep_size", value: "0", vartype: "integer" },
    { name: "password_encryption", value: "md5", vartype: "enum" },
    { name: "restart_after_crash", value: "off", vartype: "bool" },
    { name: "synchronous_standby_names", value: "walproposer", vartype: "string" },
    // The neon storage manager MUST be preloaded, or Postgres reads catalog files
    // from local disk and fails with "could not open file global/1260".
    { name: "shared_preload_libraries", value: "neon", vartype: "string" },
    { name: "neon.safekeepers", value: safekeepers, vartype: "string" },
    { name: "neon.timeline_id", value: p.timelineId, vartype: "string" },
    { name: "neon.tenant_id", value: p.tenantId, vartype: "string" },
    { name: "neon.pageserver_connstring", value: p.pageserverConnstring, vartype: "string" },
    { name: "max_replication_write_lag", value: "500MB", vartype: "string" },
    { name: "max_replication_flush_lag", value: "10GB", vartype: "string" },
  ];

  return {
    format_version: 1.0,
    mode: "Primary",
    suspend_timeout_seconds: -1,
    tenant_id: p.tenantId,
    timeline_id: p.timelineId,
    pageserver_connstring: p.pageserverConnstring,
    safekeeper_connstrings: p.safekeeperConnstrings,
    cluster: {
      cluster_id: name,
      name,
      state: null,
      roles: [{ name: LOCAL_ROLE, encrypted_password: LOCAL_PASSWORD_MD5, options: null }],
      databases: [],
      settings,
      postgresql_conf: null,
    },
  };
}

/** Wraps a ComputeSpec into the ComputeConfig object compute_ctl -c expects. */
export function buildComputeConfig(spec: Record<string, unknown>): Record<string, unknown> {
  return { spec, compute_ctl_config: { jwks: { keys: [] }, tls: null } };
}
