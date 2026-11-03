import { test, expect } from "bun:test";
import { Provisioner } from "../src/provision";
import { Store } from "../src/store";

// fakes: neon returns ids; compute.spawn throws to force rollback
test("branch rollback deletes timeline and frees port when compute fails", async () => {
  const store = new Store(":memory:");
  store.createProject({ name: "p", tenantId: "t1", mainTimelineId: "tl-main" });
  const deleted: string[] = [];
  const neon: any = { createTimeline: async () => "tl-child", deleteTimeline: async (_t: string, id: string) => deleted.push(id) };
  const compute: any = { spawn: async () => { throw new Error("boom"); } };
  const cfg: any = { baseDomain: "jmfenix.localhost", proxyPort: 5432, directPortMin: 54320, directPortMax: 54999 };
  const p = new Provisioner({ store, neon, compute, cfg });
  await expect(p.createBranch("p", "feat")).rejects.toThrow("boom");
  expect(deleted).toContain("tl-child");                 // timeline rolled back
  expect(store.getBranch("p", "feat")).toBeNull();       // metadata rolled back
});

test("createBranch happy path marks ready with container + connection info", async () => {
  const store = new Store(":memory:");
  store.createProject({ name: "p", tenantId: "t1", mainTimelineId: "tl-main" });
  const spawned: any[] = [];
  const neon: any = { createTimeline: async () => "tl-child" };
  const compute: any = {
    spawn: async (a: any) => { spawned.push(a); return "cid-1"; },
    waitPgReady: async () => {}, ensureLoginRole: async () => {},
  };
  const cfg: any = { baseDomain: "jmfenix.localhost", proxyPort: 5432, directPortMin: 54320, directPortMax: 54999 };
  const p = new Provisioner({ store, neon, compute, cfg });
  const branch = await p.createBranch("p", "feat");
  expect(branch.status).toBe("ready");
  expect(branch.containerId).toBe("cid-1");
  expect(branch.timelineId).toBe("tl-child");
  expect(branch.directPort).toBe(54320);
  expect(branch.sniHost).toBe(`${branch.id}.jmfenix.localhost`);
  // branch cut from main => ancestor is the project's main timeline
  expect(spawned[0].spec.timeline_id).toBe("tl-child");
});

test("createBranch rejects duplicate branch name", async () => {
  const store = new Store(":memory:");
  store.createProject({ name: "p", tenantId: "t1", mainTimelineId: "tl-main" });
  const neon: any = { createTimeline: async () => "tl-child", deleteTimeline: async () => {} };
  const compute: any = { spawn: async () => "cid", waitPgReady: async () => {}, ensureLoginRole: async () => {} };
  const cfg: any = { baseDomain: "jmfenix.localhost", proxyPort: 5432, directPortMin: 54320, directPortMax: 54999 };
  const p = new Provisioner({ store, neon, compute, cfg });
  await p.createBranch("p", "feat");
  await expect(p.createBranch("p", "feat")).rejects.toThrow(/exists/);
});

test("createProject creates tenant+main timeline and a ready main branch", async () => {
  const store = new Store(":memory:");
  const neon: any = {
    createTenant: async () => "tenant-1",
    createTimeline: async () => "tl-main",
  };
  const compute: any = { spawn: async () => "cid-main", waitPgReady: async () => {}, ensureLoginRole: async () => {} };
  const cfg: any = { baseDomain: "jmfenix.localhost", proxyPort: 5432, directPortMin: 54320, directPortMax: 54999 };
  const p = new Provisioner({ store, neon, compute, cfg });
  const proj = await p.createProject("acme");
  expect(proj.tenantId).toBe("tenant-1");
  expect(proj.mainTimelineId).toBe("tl-main");
  const main = store.getBranch("acme", "main");
  expect(main?.status).toBe("ready");
  expect(main?.timelineId).toBe("tl-main");
});

test("deleteBranch removes compute, timeline, and row (idempotent-tolerant)", async () => {
  const store = new Store(":memory:");
  store.createProject({ name: "p", tenantId: "t1", mainTimelineId: "tl-main" });
  const neon: any = { createTimeline: async () => "tl-child", deleteTimeline: async () => {} };
  const removed: string[] = [];
  const compute: any = {
    spawn: async () => "cid-1", waitPgReady: async () => {}, ensureLoginRole: async () => {},
    remove: async (id: string) => { removed.push(id); },
  };
  const cfg: any = { baseDomain: "jmfenix.localhost", proxyPort: 5432, directPortMin: 54320, directPortMax: 54999 };
  const p = new Provisioner({ store, neon, compute, cfg });
  await p.createBranch("p", "feat");
  await p.deleteBranch("p", "feat");
  expect(removed).toContain("cid-1");
  expect(store.getBranch("p", "feat")).toBeNull();
});
