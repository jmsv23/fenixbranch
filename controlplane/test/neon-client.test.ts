import { test, expect } from "bun:test";
import { PageserverClient } from "../src/neon-client";

test("createTimeline posts ancestor and returns id", async () => {
  const calls: any[] = [];
  const fakeFetch = async (url: string, init?: any) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ timeline_id: "tl-child" }), { status: 201 });
  };
  const c = new PageserverClient("http://pageserver:9898", fakeFetch as any);
  const id = await c.createTimeline("t1", { ancestorTimelineId: "tl-main" });
  expect(id).toBe("tl-child");
  expect(calls[0].url).toContain("/v1/tenant/t1/timeline");
  expect(JSON.parse(calls[0].init.body).ancestor_timeline_id).toBe("tl-main");
});

test("waitHealthy resolves on 200", async () => {
  const c = new PageserverClient("http://x", (async () => new Response("", { status: 200 })) as any);
  await c.waitHealthy(1000);
});

test("createTenant PUTs location_config with generated dashless 32-hex id", async () => {
  const calls: any[] = [];
  const fakeFetch = async (url: string, init?: any) => {
    calls.push({ url, init });
    return new Response("", { status: 200 });
  };
  const c = new PageserverClient("http://pageserver:9898", fakeFetch as any);
  const tenantId = await c.createTenant();
  expect(tenantId).toMatch(/^[0-9a-f]{32}$/); // 32 hex, no dashes
  expect(calls[0].init.method).toBe("PUT");
  expect(calls[0].url).toBe(`http://pageserver:9898/v1/tenant/${tenantId}/location_config`);
  const body = JSON.parse(calls[0].init.body);
  expect(body.mode).toBe("AttachedSingle");
  expect(body.generation).toBe(1);
});

test("createTimeline without ancestor generates id and omits ancestor field", async () => {
  const calls: any[] = [];
  const fakeFetch = async (url: string, init?: any) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ timeline_id: "tl-new" }), { status: 201 });
  };
  const c = new PageserverClient("http://pageserver:9898", fakeFetch as any);
  const id = await c.createTimeline("t1");
  expect(id).toBe("tl-new");
  const body = JSON.parse(calls[0].init.body);
  expect(body.new_timeline_id).toMatch(/^[0-9a-f]{32}$/);
  expect(body.pg_version).toBe(16);
  expect("ancestor_timeline_id" in body).toBe(false);
});

test("throws on non-2xx with body text", async () => {
  const c = new PageserverClient("http://x", (async () => new Response("kaboom", { status: 500 })) as any);
  await expect(c.deleteTenant("t1")).rejects.toThrow(/kaboom/);
});

test("delete calls issue DELETE to correct paths", async () => {
  const calls: any[] = [];
  const fakeFetch = async (url: string, init?: any) => {
    calls.push({ url, init });
    return new Response("", { status: 200 });
  };
  const c = new PageserverClient("http://pageserver:9898", fakeFetch as any);
  await c.deleteTimeline("t1", "tl1");
  await c.deleteTenant("t1");
  expect(calls[0].init.method).toBe("DELETE");
  expect(calls[0].url).toBe("http://pageserver:9898/v1/tenant/t1/timeline/tl1");
  expect(calls[1].url).toBe("http://pageserver:9898/v1/tenant/t1");
});
