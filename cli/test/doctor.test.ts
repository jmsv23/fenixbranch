import { test, expect } from "bun:test";
import { runDoctor } from "../src/doctor";

test("aggregates checks; ok=false when any fails and failing check carries a fix", async () => {
  const deps = {
    checkDocker: async () => ({ ok: true }),
    checkImages: async () => ({ ok: true }),
    checkPorts: async () => ({ ok: false, fix: "free port 5432 or set NEON_PROXY_PORT" }),
    checkCert: async () => ({ ok: true }),
    checkApi: async () => ({ ok: true }),
    resolveBaseDomain: async () => ({ ok: true }),
  };
  const report = await runDoctor(deps);
  expect(report.ok).toBe(false);
  const ports = report.checks.find((c) => c.name === "ports")!;
  expect(ports.ok).toBe(false);
  expect(ports.fix).toMatch(/NEON_PROXY_PORT/);
});

test("ok=true when all checks pass", async () => {
  const pass = async () => ({ ok: true });
  const report = await runDoctor({
    checkDocker: pass, checkImages: pass, checkPorts: pass,
    checkCert: pass, checkApi: pass, resolveBaseDomain: pass,
  });
  expect(report.ok).toBe(true);
  expect(report.checks.length).toBe(6);
});
