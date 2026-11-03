import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import Dockerode from "dockerode";
import { loadConfig } from "./config";
import { Store } from "./store";
import { PageserverClient } from "./neon-client";
import { ComputeManager } from "./docker";
import { Provisioner } from "./provision";
import { buildApp } from "./routes";
import { seedMain } from "./seed";
import { reconcile } from "./reconcile";

const NEON_NETWORK = process.env.NEON_NETWORK ?? "fenixbranch-net";

async function main() {
  const cfg = loadConfig();
  mkdirSync(dirname(cfg.dbPath), { recursive: true });

  const store = new Store(cfg.dbPath);
  const neon = new PageserverClient(cfg.pageserverUrl);
  const docker = new Dockerode();
  const compute = new ComputeManager(docker, { imageTag: cfg.imageTag, network: NEON_NETWORK });

  // Seeding runs a throwaway postgres:16 container against the target compute.
  const seed = (a: { targetDirectPort: number; fromDump?: string; fromUrl?: string }) =>
    seedMain({
      ...a,
      runContainer: async (image, cmd, opts) => {
        const c = await docker.createContainer({
          Image: image,
          Cmd: cmd,
          Env: opts.env,
          HostConfig: {
            AutoRemove: false,
            ExtraHosts: ["host.docker.internal:host-gateway"],
            NetworkMode: "bridge",
            Binds: opts.binds,
          },
        });
        await c.start();
        const status = await c.wait();
        const logs = await c.logs({ stdout: true, stderr: true }).catch(() => Buffer.from(""));
        await c.remove({ force: true }).catch(() => {});
        return { exitCode: status.StatusCode, stderr: logs.toString() };
      },
    });

  const provisioner = new Provisioner({ store, neon, compute, cfg, seed });

  // Gate flag lives on the neon client; routes read it to 503 mutating calls until ready.
  const gated = neon as PageserverClient & { healthyOnce?: boolean };
  gated.healthyOnce = false;

  const app = buildApp({ provisioner, store, neon: gated, cfg });

  // Serve immediately; mutating routes 503 until the pageserver is healthy.
  // Host-run defaults to loopback-only. In the container we bind 0.0.0.0 (set via
  // NEON_API_HOST) because host exposure is already restricted to loopback by the
  // compose publish `127.0.0.1:${NEON_API_PORT}:4000`.
  const hostname = process.env.NEON_API_HOST ?? "127.0.0.1";
  const server = Bun.serve({ port: cfg.apiPort, hostname, fetch: app.fetch });
  console.log(`control-plane API listening on http://${hostname}:${server.port}`);

  // Health-gate + self-heal in the background.
  (async () => {
    try {
      await neon.waitHealthy();
      gated.healthyOnce = true;
      console.log("pageserver healthy — mutating routes enabled");
      const { recreated } = await reconcile({ store, compute, cfg, neon });
      if (recreated.length) console.log(`reconciliation recreated: ${recreated.join(", ")}`);
    } catch (e) {
      console.error("health/reconcile failed:", e);
    }
  })();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
