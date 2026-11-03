import { Hono } from "hono";
import type { Config } from "./config";
import type { Store, BranchRow, ProjectRow } from "./store";
import type { Provisioner } from "./provision";
import { slugify } from "./slug";
import { primaryUrl, directUrl } from "./connstr";

export interface RoutesDeps {
  provisioner: Provisioner;
  store: Store;
  neon: { healthyOnce?: boolean };
  cfg: Pick<Config, "proxyPort">;
}

export function buildApp(deps: RoutesDeps): Hono {
  const app = new Hono();

  const withUrls = (b: BranchRow) => ({
    ...b,
    primaryUrl: primaryUrl(b.sniHost, deps.cfg.proxyPort),
    directUrl: directUrl(b.directPort),
  });

  const projectDetail = (proj: ProjectRow) => ({
    ...proj,
    branches: deps.store.listBranches(proj.name).map(withUrls),
  });

  // Mutating routes are gated until the pageserver has been healthy at least once.
  const gate = (): Response | null =>
    deps.neon.healthyOnce ? null : new Response(JSON.stringify({ error: "pageserver not ready" }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });

  const mapError = (e: unknown): { status: 400 | 404 | 409 | 500; error: string } => {
    const msg = e instanceof Error ? e.message : String(e);
    if (/not found/i.test(msg)) return { status: 404, error: msg };
    if (/already exists|exists/i.test(msg)) return { status: 409, error: msg };
    return { status: 500, error: msg };
  };

  app.get("/health", (c) => c.json({ ok: deps.neon.healthyOnce === true }));

  app.get("/projects", (c) => c.json(deps.store.listProjects()));

  app.post("/projects", async (c) => {
    const g = gate();
    if (g) return g;
    const body = await c.req.json().catch(() => ({}));
    if (!body?.name || typeof body.name !== "string") return c.json({ error: "name is required" }, 400);
    const name = slugify(body.name);
    if (!name) return c.json({ error: "name is empty after slugify" }, 400);
    try {
      const proj = await deps.provisioner.createProject(name, { fromDump: body.fromDump, fromUrl: body.fromUrl });
      const full = deps.store.getProject(proj.name);
      return c.json(full ? projectDetail(full) : proj, 201);
    } catch (e) {
      const { status, error } = mapError(e);
      return c.json({ error }, status);
    }
  });

  app.get("/projects/:project", (c) => {
    const proj = deps.store.getProject(c.req.param("project"));
    if (!proj) return c.json({ error: "project not found" }, 404);
    return c.json(projectDetail(proj));
  });

  app.delete("/projects/:project", async (c) => {
    const g = gate();
    if (g) return g;
    try {
      await deps.provisioner.deleteProject(c.req.param("project"));
      return c.json({ ok: true });
    } catch (e) {
      const { status, error } = mapError(e);
      return c.json({ error }, status);
    }
  });

  app.post("/projects/:project/branches", async (c) => {
    const g = gate();
    if (g) return g;
    const body = await c.req.json().catch(() => ({}));
    if (!body?.name || typeof body.name !== "string") return c.json({ error: "name is required" }, 400);
    const name = slugify(body.name);
    if (!name) return c.json({ error: "name is empty after slugify" }, 400);
    try {
      const branch = await deps.provisioner.createBranch(c.req.param("project"), name);
      return c.json(withUrls(branch), 201);
    } catch (e) {
      const { status, error } = mapError(e);
      return c.json({ error }, status);
    }
  });

  app.delete("/projects/:project/branches/:branch", async (c) => {
    const g = gate();
    if (g) return g;
    try {
      await deps.provisioner.deleteBranch(c.req.param("project"), c.req.param("branch"));
      return c.json({ ok: true });
    } catch (e) {
      const { status, error } = mapError(e);
      return c.json({ error }, status);
    }
  });

  app.post("/projects/:project/branches/:branch/stop", async (c) => {
    const g = gate();
    if (g) return g;
    try {
      const branch = await deps.provisioner.stopBranch(c.req.param("project"), c.req.param("branch"));
      return c.json(withUrls(branch));
    } catch (e) {
      const { status, error } = mapError(e);
      return c.json({ error }, status);
    }
  });

  app.post("/projects/:project/branches/:branch/start", async (c) => {
    const g = gate();
    if (g) return g;
    try {
      const branch = await deps.provisioner.startBranch(c.req.param("project"), c.req.param("branch"));
      return c.json(withUrls(branch));
    } catch (e) {
      const { status, error } = mapError(e);
      return c.json({ error }, status);
    }
  });

  return app;
}
