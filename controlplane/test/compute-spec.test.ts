import { test, expect } from "bun:test";
import { buildComputeSpec } from "../src/compute-spec";
test("spec maps ids and connstrings", () => {
  const s: any = buildComputeSpec({ tenantId: "t1", timelineId: "tl1",
    pageserverConnstring: "postgresql://no@pageserver:6400", safekeeperConnstrings: ["safekeeper:5454"] });
  expect(s.tenant_id).toBe("t1");
  expect(s.timeline_id).toBe("tl1");
  expect(s.pageserver_connstring).toContain("pageserver");
  expect(Array.isArray(s.safekeeper_connstrings)).toBe(true);
});

test("spec sets primary mode, postgres role, and port 55433", () => {
  const s: any = buildComputeSpec({ tenantId: "t1", timelineId: "tl1",
    pageserverConnstring: "postgresql://no@pageserver:6400", safekeeperConnstrings: ["safekeeper:5454"] });
  expect(s.mode).toBe("Primary");
  expect(s.format_version).toBe(1.0);
  expect(s.cluster.roles.some((r: any) => r.name === "postgres")).toBe(true);
  const portSetting = s.cluster.settings.find((x: any) => x.name === "port");
  expect(portSetting.value).toBe("55433");
});
