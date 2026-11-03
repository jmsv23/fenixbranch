import type { Config } from "./config";
import type { Store, ProjectRow, BranchRow } from "./store";
import type { PageserverClient } from "./neon-client";
import type { ComputeManager } from "./docker";
import { endpointId, sniHost } from "./slug";
import { allocatePort } from "./ports";
import { buildComputeSpec, LOCAL_ROLE, LOCAL_PASSWORD } from "./compute-spec";

const DEFAULT_PAGESERVER_CONNSTRING = "host=pageserver port=6400";
const DEFAULT_SAFEKEEPER_CONNSTRINGS = ["safekeeper:5454"];

export interface SeedOptions {
  fromDump?: string;
  fromUrl?: string;
}

/** Injected seeding function; Task 13 wires the real implementation. */
export type SeedFn = (a: { targetDirectPort: number } & SeedOptions) => Promise<void>;

export interface ProvisionerDeps {
  store: Store;
  neon: PageserverClient;
  compute: ComputeManager;
  cfg: Config & { pageserverConnstring?: string; safekeeperConnstrings?: string[] };
  seed?: SeedFn;
}

type Compensation = () => Promise<void>;

export class Provisioner {
  constructor(private deps: ProvisionerDeps) {}

  private async rollback(comps: Compensation[]): Promise<void> {
    for (const c of comps.reverse()) {
      await c().catch(() => {});
    }
  }

  private pageserverConnstring(): string {
    return this.deps.cfg.pageserverConnstring ?? DEFAULT_PAGESERVER_CONNSTRING;
  }

  private safekeeperConnstrings(): string[] {
    return this.deps.cfg.safekeeperConnstrings ?? DEFAULT_SAFEKEEPER_CONNSTRINGS;
  }

  /**
   * Allocates a port, inserts a provisioning row, spawns compute, waits for
   * Postgres readiness, and marks the branch ready. Appends compensations to
   * `comps` so the caller can roll back on a later failure.
   */
  private async provisionCompute(
    project: string,
    branch: string,
    tenantId: string,
    timelineId: string,
    comps: Compensation[],
  ): Promise<BranchRow> {
    const id = endpointId(project, branch);
    const host = sniHost(id, this.deps.cfg.baseDomain);
    const port = allocatePort(this.deps.store.usedDirectPorts(), this.deps.cfg.directPortMin, this.deps.cfg.directPortMax);

    this.deps.store.createBranch({
      id,
      project,
      name: branch,
      timelineId,
      containerId: null,
      directPort: port,
      sniHost: host,
      status: "provisioning",
      createdAt: new Date().toISOString(),
    });
    comps.push(async () => this.deps.store.deleteBranch(id));

    const spec = buildComputeSpec({
      tenantId,
      timelineId,
      pageserverConnstring: this.pageserverConnstring(),
      safekeeperConnstrings: this.safekeeperConnstrings(),
      endpointId: id,
    });

    const containerId = await this.deps.compute.spawn({ endpointId: id, sniHost: host, directPort: port, spec });
    comps.push(async () => this.deps.compute.remove(containerId));

    // Probe the compute's in-network address (id resolves on fenixbranch-net), not the
    // host-published port — the control plane runs containerized.
    await this.deps.compute.waitPgReady(id);
    await this.deps.compute.ensureLoginRole(containerId, LOCAL_ROLE, LOCAL_PASSWORD);
    this.deps.store.updateBranchStatus(id, "ready", containerId);
    return this.deps.store.getBranch(project, branch)!;
  }

  async createProject(name: string, seed?: SeedOptions): Promise<ProjectRow> {
    if (this.deps.store.getProject(name)) throw new Error(`project ${name} already exists`);
    const comps: Compensation[] = [];
    try {
      const tenantId = await this.deps.neon.createTenant();
      comps.push(async () => this.deps.neon.deleteTenant(tenantId));

      const mainTimelineId = await this.deps.neon.createTimeline(tenantId);
      comps.push(async () => this.deps.neon.deleteTimeline(tenantId, mainTimelineId));

      this.deps.store.createProject({ name, tenantId, mainTimelineId });
      comps.push(async () => this.deps.store.deleteProject(name));

      const main = await this.provisionCompute(name, "main", tenantId, mainTimelineId, comps);

      if (seed && (seed.fromDump || seed.fromUrl) && this.deps.seed) {
        await this.deps.seed({ targetDirectPort: main.directPort, ...seed });
      }

      return this.deps.store.getProject(name)!;
    } catch (e) {
      await this.rollback(comps);
      throw e;
    }
  }

  async createBranch(project: string, branch: string): Promise<BranchRow> {
    const proj = this.deps.store.getProject(project);
    if (!proj) throw new Error(`project ${project} not found`);
    if (this.deps.store.getBranch(project, branch)) throw new Error(`branch ${branch} already exists`);

    const comps: Compensation[] = [];
    try {
      // Branches are always cut from main (one level of nesting).
      const timelineId = await this.deps.neon.createTimeline(proj.tenantId, {
        ancestorTimelineId: proj.mainTimelineId,
      });
      comps.push(async () => this.deps.neon.deleteTimeline(proj.tenantId, timelineId));

      return await this.provisionCompute(project, branch, proj.tenantId, timelineId, comps);
    } catch (e) {
      await this.rollback(comps);
      throw e;
    }
  }

  async stopBranch(project: string, branch: string): Promise<BranchRow> {
    const row = this.deps.store.getBranch(project, branch);
    if (!row) throw new Error(`branch ${branch} not found`);
    if (row.containerId) await this.deps.compute.stop(row.containerId).catch(() => {});
    this.deps.store.updateBranchStatus(row.id, "stopped");
    return this.deps.store.getBranch(project, branch)!;
  }

  async startBranch(project: string, branch: string): Promise<BranchRow> {
    const proj = this.deps.store.getProject(project);
    if (!proj) throw new Error(`project ${project} not found`);
    const row = this.deps.store.getBranch(project, branch);
    if (!row) throw new Error(`branch ${branch} not found`);
    if (row.containerId) await this.deps.compute.remove(row.containerId).catch(() => {});
    const spec = buildComputeSpec({
      tenantId: proj.tenantId,
      timelineId: row.timelineId,
      pageserverConnstring: this.pageserverConnstring(),
      safekeeperConnstrings: this.safekeeperConnstrings(),
      endpointId: row.id,
    });
    const containerId = await this.deps.compute.spawn({
      endpointId: row.id,
      sniHost: row.sniHost,
      directPort: row.directPort,
      spec,
    });
    await this.deps.compute.waitPgReady(row.id);
    await this.deps.compute.ensureLoginRole(containerId, LOCAL_ROLE, LOCAL_PASSWORD);
    this.deps.store.updateBranchStatus(row.id, "ready", containerId);
    return this.deps.store.getBranch(project, branch)!;
  }

  async deleteBranch(project: string, branch: string): Promise<void> {
    const proj = this.deps.store.getProject(project);
    const row = this.deps.store.getBranch(project, branch);
    if (!row) return; // idempotent
    if (row.containerId) await this.deps.compute.remove(row.containerId).catch(() => {});
    if (proj) await this.deps.neon.deleteTimeline(proj.tenantId, row.timelineId).catch(() => {});
    this.deps.store.deleteBranch(row.id);
  }

  async deleteProject(project: string): Promise<void> {
    const proj = this.deps.store.getProject(project);
    if (!proj) return; // idempotent
    for (const b of this.deps.store.listBranches(project)) {
      if (b.containerId) await this.deps.compute.remove(b.containerId).catch(() => {});
    }
    await this.deps.neon.deleteTenant(proj.tenantId).catch(() => {});
    this.deps.store.deleteProject(project); // cascades branch rows
  }
}
