import { test, expect } from "bun:test";
import { Store } from "../src/store";

function seed() {
  const s = new Store(":memory:");
  s.createProject({ name: "clipperia", tenantId: "t1", mainTimelineId: "tl-main" });
  return s;
}

test("project CRUD", () => {
  const s = seed();
  expect(s.getProject("clipperia")?.tenantId).toBe("t1");
  expect(s.listProjects().length).toBe(1);
  s.deleteProject("clipperia");
  expect(s.getProject("clipperia")).toBeNull();
});

test("branch lifecycle + port tracking + cascade", () => {
  const s = seed();
  s.createBranch({ id: "ep-clipperia-main", project: "clipperia", name: "main",
    timelineId: "tl-main", containerId: null, directPort: 54320, sniHost: "ep-clipperia-main.jmfenix.localhost",
    status: "provisioning", createdAt: "now" });
  s.updateBranchStatus("ep-clipperia-main", "ready", "c123");
  expect(s.getBranch("clipperia", "main")?.status).toBe("ready");
  expect(s.getBranch("clipperia", "main")?.containerId).toBe("c123");
  expect(s.usedDirectPorts()).toContain(54320);
  s.deleteProject("clipperia");
  expect(s.listBranches("clipperia").length).toBe(0); // ON DELETE CASCADE
});
