import { test, expect } from "bun:test";
import { loadConfig } from "../src/config";

test("defaults", () => {
  const c = loadConfig({ NEON_IMAGE_TAG: "x" });
  expect(c.proxyPort).toBe(5432);
  expect(c.baseDomain).toBe("jmfenix.localhost");
  expect(c.directPortMin).toBe(54320);
  expect(c.directPortMax).toBe(54999);
  expect(c.apiPort).toBe(4000);
});

test("overrides + validation", () => {
  const c = loadConfig({ NEON_IMAGE_TAG: "x", NEON_PROXY_PORT: "6000", NEON_BASE_DOMAIN: "acme.localhost" });
  expect(c.proxyPort).toBe(6000);
  expect(c.baseDomain).toBe("acme.localhost");
  expect(() => loadConfig({})).toThrow(/NEON_IMAGE_TAG/);
  expect(() => loadConfig({ NEON_IMAGE_TAG: "x", NEON_DIRECT_PORT_MIN: "60000", NEON_DIRECT_PORT_MAX: "50000" })).toThrow(/range/);
});
