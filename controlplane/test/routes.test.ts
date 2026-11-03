import { test, expect } from "bun:test";
import { buildApp } from "../src/routes";

const branch = { id: "ep-p-main", project: "p", name: "main", timelineId: "tl", containerId: "c",
  directPort: 54320, sniHost: "ep-p-main.jmfenix.localhost", status: "ready", createdAt: "n" };

function fakeDeps(over: any = {}) {
  const store: any = {
    getProject: () => ({ name: "p", tenantId: "t", mainTimelineId: "tl", createdAt: "n" }),
    listProjects: () => [{ name: "p", tenantId: "t", mainTimelineId: "tl", createdAt: "n" }],
    listBranches: () => [branch],
    getBranch: () => branch,
    ...over.store,
  };
  const provisioner: any = {
    createProject: async () => ({ name: "p" }),
    createBranch: async () => branch,
    deleteBranch: async () => {},
    deleteProject: async () => {},
    ...over.provisioner,
  };
  const cfg: any = { proxyPort: 5432 };
  const neon: any = { healthyOnce: true, ...over.neon };
  return { provisioner, store, neon, cfg };
}

test("POST /projects then GET returns connection strings", async () => {
  const app = buildApp(fakeDeps());
  const res = await app.request("/projects/p");
  const body = await res.json();
  expect(body.branches[0].primaryUrl).toContain("ep-p-main.jmfenix.localhost:5432");
  expect(body.branches[0].directUrl).toContain(":54320");
});

test("GET /health reports gate state", async () => {
  const app = buildApp(fakeDeps());
  const res = await app.request("/health");
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.ok).toBe(true);
});

test("POST /projects validates body name", async () => {
  const app = buildApp(fakeDeps());
  const res = await app.request("/projects", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}),
  });
  expect(res.status).toBe(400);
});

test("POST /projects creates and returns 201", async () => {
  const created: string[] = [];
  const app = buildApp(fakeDeps({ provisioner: { createProject: async (n: string) => { created.push(n); return { name: n }; } } }));
  const res = await app.request("/projects", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Acme App" }),
  });
  expect(res.status).toBe(201);
  expect(created[0]).toBe("acme-app"); // slugified
});

test("mutating route returns 503 until pageserver healthy", async () => {
  const app = buildApp(fakeDeps({ neon: { healthyOnce: false } }));
  const res = await app.request("/projects", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "x" }),
  });
  expect(res.status).toBe(503);
});

test("GET missing project returns 404", async () => {
  const app = buildApp(fakeDeps({ store: { getProject: () => null } }));
  const res = await app.request("/projects/nope");
  expect(res.status).toBe(404);
});

test("POST create branch returns 201 with connection strings", async () => {
  const app = buildApp(fakeDeps());
  const res = await app.request("/projects/p/branches", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "feat" }),
  });
  expect(res.status).toBe(201);
  const body = await res.json();
  expect(body.primaryUrl).toContain(":5432");
  expect(body.directUrl).toContain(":54320");
});
