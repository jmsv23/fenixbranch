import type { Config } from "./config";
import type { Store } from "./store";
import type { ComputeManager } from "./docker";
import type { PageserverClient } from "./neon-client";
import { buildComputeSpec } from "./compute-spec";

const DEFAULT_PAGESERVER_CONNSTRING = "host=pageserver port=6400";
const DEFAULT_SAFEKEEPER_CONNSTRINGS = ["safekeeper:5454"];

export interface ReconcileDeps {
  store: Store;
  compute: ComputeManager;
  cfg: Config & { pageserverConnstring?: string; safekeeperConnstrings?: string[] };
  neon: PageserverClient;
}

/**
 * Self-healing on boot: for every branch recorded as `ready` whose compute
 * container is gone, rebuild the spec from stored fields and respawn it.
 * `stopped` branches are intentionally left down.
 */
export async function reconcile(deps: ReconcileDeps): Promise<{ recreated: string[] }> {
  const recreated: string[] = [];
  for (const proj of deps.store.listProjects()) {
    for (const b of deps.store.listBranches(proj.name)) {
      if (b.status !== "ready") continue;
      const existing = await deps.compute.findByEndpoint(b.id);
      if (existing) continue;

      const spec = buildComputeSpec({
        tenantId: proj.tenantId,
        timelineId: b.timelineId,
        pageserverConnstring: deps.cfg.pageserverConnstring ?? DEFAULT_PAGESERVER_CONNSTRING,
        safekeeperConnstrings: deps.cfg.safekeeperConnstrings ?? DEFAULT_SAFEKEEPER_CONNSTRINGS,
        endpointId: b.id,
      });
      const containerId = await deps.compute.spawn({
        endpointId: b.id,
        sniHost: b.sniHost,
        directPort: b.directPort,
        spec,
      });
      await deps.compute.waitPgReady(b.id);
      deps.store.updateBranchStatus(b.id, "ready", containerId);
      recreated.push(b.id);
    }
  }
  return { recreated };
}
