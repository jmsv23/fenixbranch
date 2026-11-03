import { test, expect } from "bun:test";
import { reconcile } from "../src/reconcile";
import { Store } from "../src/store";

function seedStore() {
  const s = new Store(":memory:");
  s.createProject({ name: "p", tenantId: "t1", mainTimelineId: "tl-main" });
  s.createBranch({ id: "ep-p-main", project: "p", name: "main", timelineId: "tl-main",
    containerId: "old-c", directPort: 54320, sniHost: "ep-p-main.jmfenix.localhost", status: "ready", createdAt: "n" });
  s.createBranch({ id: "ep-p-stp", project: "p", name: "stp", timelineId: "tl-stp",
    containerId: null, directPort: 54321, sniHost: "ep-p-stp.jmfenix.localhost", status: "stopped", createdAt: "n" });
  return s;
}

test("recreates ready branch missing its container, leaves stopped alone", async () => {
  const store = seedStore();
  const spawned: any[] = [];
  const compute: any = {
    findByEndpoint: async (id: string) => (id === "ep-p-main" ? null : "exists"),
    spawn: async (a: any) => { spawned.push(a); return "new-c"; },
    waitPgReady: async () => {},
  };
  const cfg: any = { baseDomain: "jmfenix.localhost" };
  const neon: any = {};
  const { recreated } = await reconcile({ store, compute, cfg, neon });
  expect(recreated).toEqual(["ep-p-main"]);
  expect(spawned[0].spec.timeline_id).toBe("tl-main"); // rebuilt spec from stored fields
  expect(store.getBranch("p", "main")?.containerId).toBe("new-c");
  // stopped branch untouched
  expect(store.getBranch("p", "stp")?.status).toBe("stopped");
  expect(store.getBranch("p", "stp")?.containerId).toBeNull();
});

test("no-op when all ready branches still have containers", async () => {
  const store = seedStore();
  const compute: any = { findByEndpoint: async () => "still-here", spawn: async () => "x", waitPgReady: async () => {} };
  const { recreated } = await reconcile({ store, compute, cfg: { baseDomain: "d" } as any, neon: {} as any });
  expect(recreated).toEqual([]);
});
