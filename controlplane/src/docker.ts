import type Dockerode from "dockerode";
import { buildComputeConfig } from "./compute-spec";

const COMPUTE_REPO = "neondatabase/compute-node-v16";
const COMPUTE_PG_PORT = "55433";
const ENDPOINT_LABEL = "neon.endpoint";

export interface ComputeManagerOpts {
  imageTag: string;
  network: string;
}

export interface SpawnArgs {
  endpointId: string;
  sniHost: string;
  directPort: number;
  spec: Record<string, unknown>;
}

/** Traefik TCP-router labels that route the Postgres SNI host to this compute's :55433. */
export function traefikLabels(endpointId: string, sniHost: string): Record<string, string> {
  const r = `traefik.tcp.routers.${endpointId}`;
  const s = `traefik.tcp.services.${endpointId}`;
  return {
    "traefik.enable": "true",
    [`${r}.entrypoints`]: "postgres",
    [`${r}.rule`]: `HostSNI(\`${sniHost}\`)`,
    [`${r}.tls`]: "true",
    [`${s}.loadbalancer.server.port`]: COMPUTE_PG_PORT,
  };
}

export class ComputeManager {
  constructor(
    private docker: Dockerode,
    private opts: ComputeManagerOpts,
  ) {}

  async spawn(a: SpawnArgs): Promise<string> {
    const config = buildComputeConfig(a.spec);
    // compute_ctl for this image takes -c <ComputeConfig json> + --pgdata/--connstr/--compute-id.
    // We deliver the config via env (portable even when the control plane is itself containerized)
    // and write it to a file inside the container before exec'ing compute_ctl.
    // The compute image runs as the non-root `postgres` user; /tmp and
    // /var/db/postgres/compute are writable, / is not.
    const script =
      `printf '%s' "$COMPUTE_CONFIG" > /tmp/compute-config.json && ` +
      `exec compute_ctl --pgdata /var/db/postgres/compute ` +
      `-b /usr/local/bin/postgres --dev ` +
      `--connstr postgresql://cloud_admin@localhost:${COMPUTE_PG_PORT}/postgres ` +
      `--compute-id ${a.endpointId} -c /tmp/compute-config.json`;

    const container = await this.docker.createContainer({
      name: `fenixbranch-compute-${a.endpointId}`,
      Image: `${COMPUTE_REPO}:${this.opts.imageTag}`,
      Entrypoint: ["/bin/sh", "-c"],
      Cmd: [script],
      Env: [`COMPUTE_CONFIG=${JSON.stringify(config)}`],
      Labels: { ...traefikLabels(a.endpointId, a.sniHost), [ENDPOINT_LABEL]: a.endpointId },
      ExposedPorts: { [`${COMPUTE_PG_PORT}/tcp`]: {} },
      HostConfig: {
        PortBindings: {
          [`${COMPUTE_PG_PORT}/tcp`]: [{ HostIp: "127.0.0.1", HostPort: String(a.directPort) }],
        },
        RestartPolicy: { Name: "unless-stopped" },
      },
      NetworkingConfig: {
        EndpointsConfig: { [this.opts.network]: { Aliases: [a.endpointId] } },
      },
    } as Dockerode.ContainerCreateOptions);

    await container.start();
    return container.id;
  }

  /**
   * Sets a deterministic login password for a role by exec'ing psql inside the
   * compute as cloud_admin over the container's trusted loopback (pg_hba trusts
   * 127.0.0.1 in-container). compute_ctl's own password handling is opaque, so we
   * set it explicitly to keep the emitted connection strings valid.
   */
  async ensureLoginRole(containerId: string, role: string, password: string): Promise<void> {
    // SUPERUSER gives the local dev role full access (Postgres 15+ withholds
    // CREATE on schema public from non-owners otherwise).
    const sql = `ALTER ROLE "${role}" WITH LOGIN SUPERUSER PASSWORD '${password}'`;
    const exec = await this.docker.getContainer(containerId).exec({
      Cmd: ["psql", "-h", "127.0.0.1", "-p", COMPUTE_PG_PORT, "-U", "cloud_admin", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-c", sql],
      AttachStdout: true,
      AttachStderr: true,
    });
    const stream = await exec.start({});
    await new Promise<void>((resolve) => {
      stream.on("data", () => {});
      stream.on("end", resolve);
      stream.on("close", resolve);
    });
    const info = await exec.inspect();
    if (info.ExitCode !== 0) throw new Error(`ensureLoginRole failed (exit ${info.ExitCode})`);
  }

  async stop(containerId: string): Promise<void> {
    await this.docker.getContainer(containerId).stop().catch(() => {});
  }

  async remove(containerId: string): Promise<void> {
    await this.docker.getContainer(containerId).remove({ force: true }).catch(() => {});
  }

  /** Returns the container id for an endpoint (running or stopped), or null. */
  async findByEndpoint(endpointId: string): Promise<string | null> {
    const list = await this.docker.listContainers({
      all: true,
      filters: { label: [`${ENDPOINT_LABEL}=${endpointId}`] },
    });
    return list.length > 0 ? list[0].Id : null;
  }

  /**
   * Waits until Postgres accepts connections at the compute's in-network address
   * (`host:55433` on fenixbranch-net). We probe the in-network address rather than the
   * host-published directPort because the control plane runs containerized and its
   * own 127.0.0.1 is not where the compute's port is published.
   */
  async waitPgReady(host: string, timeoutMs = 60_000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (await isPgReady(host, Number(COMPUTE_PG_PORT))) return;
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error(`postgres at ${host}:${COMPUTE_PG_PORT} not ready within ${timeoutMs}ms`);
  }
}

// Postgres SSLRequest packet: Int32 length=8, Int32 code=80877103.
const SSL_REQUEST = new Uint8Array([0, 0, 0, 8, 4, 210, 22, 47]);

/**
 * Probes a Postgres port by sending an SSLRequest and awaiting the server's
 * single-byte 'S'/'N' reply. Resolves false on connection refusal or timeout.
 */
export function isPgReady(host: string, port: number, timeoutMs = 1000): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (v: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        socketRef?.end();
      } catch {}
      resolve(v);
    };
    const timer = setTimeout(() => done(false), timeoutMs);
    let socketRef: { end: () => void; write: (d: Uint8Array) => void } | undefined;

    Bun.connect({
      hostname: host,
      port,
      socket: {
        open(socket) {
          socketRef = socket as unknown as typeof socketRef;
          socket.write(SSL_REQUEST);
        },
        data(_socket, data) {
          done(data.length > 0 && (data[0] === 0x53 /* 'S' */ || data[0] === 0x4e /* 'N' */));
        },
        error() {
          done(false);
        },
        close() {
          done(false);
        },
        connectError() {
          done(false);
        },
      },
    }).catch(() => done(false));
  });
}
