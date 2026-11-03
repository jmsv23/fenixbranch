import { test, expect } from "bun:test";
import { ApiClient } from "../src/api";

function fake(status: number, body: unknown) {
  const calls: any[] = [];
  const fetchFn = async (url: string, init?: any) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  };
  return { calls, fetchFn };
}

test("createBranch POSTs to the branches endpoint with the name", async () => {
  const { calls, fetchFn } = fake(201, { name: "feat", status: "ready", directUrl: "d", primaryUrl: "p" });
  const c = new ApiClient("http://127.0.0.1:4000", fetchFn as any);
  const branch = await c.createBranch("proj", "feat");
  expect(branch.status).toBe("ready");
  expect(calls[0].url).toBe("http://127.0.0.1:4000/projects/proj/branches");
  expect(calls[0].init.method).toBe("POST");
  expect(JSON.parse(calls[0].init.body).name).toBe("feat");
});

test("initProject posts name + seed options", async () => {
  const { calls, fetchFn } = fake(201, { name: "proj", branches: [] });
  const c = new ApiClient("http://127.0.0.1:4000", fetchFn as any);
  await c.initProject("proj", { fromDump: "/x.sql" });
  expect(calls[0].url).toBe("http://127.0.0.1:4000/projects");
  const body = JSON.parse(calls[0].init.body);
  expect(body.name).toBe("proj");
  expect(body.fromDump).toBe("/x.sql");
});

test("getProject GETs project detail", async () => {
  const { calls, fetchFn } = fake(200, { name: "proj", branches: [{ name: "main" }] });
  const c = new ApiClient("http://127.0.0.1:4000", fetchFn as any);
  const p = await c.getProject("proj");
  expect(p.branches[0].name).toBe("main");
  expect(calls[0].url).toBe("http://127.0.0.1:4000/projects/proj");
});

test("non-2xx throws with the API error message", async () => {
  const { fetchFn } = fake(409, { error: "branch feat already exists" });
  const c = new ApiClient("http://127.0.0.1:4000", fetchFn as any);
  await expect(c.createBranch("proj", "feat")).rejects.toThrow(/already exists/);
});

test("deleteBranch DELETEs and stop/start POST to sub-paths", async () => {
  const { calls, fetchFn } = fake(200, { ok: true });
  const c = new ApiClient("http://127.0.0.1:4000", fetchFn as any);
  await c.deleteBranch("proj", "feat");
  await c.stop("proj", "feat");
  await c.start("proj", "feat");
  expect(calls[0].init.method).toBe("DELETE");
  expect(calls[0].url).toBe("http://127.0.0.1:4000/projects/proj/branches/feat");
  expect(calls[1].url).toBe("http://127.0.0.1:4000/projects/proj/branches/feat/stop");
  expect(calls[2].url).toBe("http://127.0.0.1:4000/projects/proj/branches/feat/start");
});
