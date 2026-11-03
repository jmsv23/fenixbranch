// Typed client for the control-plane HTTP API.

export interface Branch {
  id: string;
  project: string;
  name: string;
  status: string;
  directPort: number;
  sniHost: string;
  primaryUrl: string;
  directUrl: string;
}

export interface ProjectDetail {
  name: string;
  tenantId: string;
  mainTimelineId: string;
  branches: Branch[];
}

export interface SeedOptions {
  fromDump?: string;
  fromUrl?: string;
}

export class ApiClient {
  constructor(
    private baseUrl: string,
    private fetchFn: typeof fetch = fetch,
  ) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
  }

  private async req(path: string, init?: RequestInit): Promise<any> {
    const res = await this.fetchFn(`${this.baseUrl}${path}`, init);
    const text = await res.text();
    let json: any = undefined;
    try {
      json = text ? JSON.parse(text) : undefined;
    } catch {
      /* non-JSON body */
    }
    if (!res.ok) {
      const msg = json?.error ?? text ?? `HTTP ${res.status}`;
      throw new Error(msg);
    }
    return json;
  }

  private post(path: string, body?: unknown): Promise<any> {
    return this.req(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  health(): Promise<{ ok: boolean }> {
    return this.req("/health");
  }

  initProject(name: string, seed: SeedOptions = {}): Promise<ProjectDetail> {
    return this.post("/projects", { name, ...seed });
  }

  listProjects(): Promise<{ name: string }[]> {
    return this.req("/projects");
  }

  getProject(name: string): Promise<ProjectDetail> {
    return this.req(`/projects/${encodeURIComponent(name)}`);
  }

  deleteProject(name: string): Promise<{ ok: boolean }> {
    return this.req(`/projects/${encodeURIComponent(name)}`, { method: "DELETE" });
  }

  createBranch(project: string, name: string): Promise<Branch> {
    return this.post(`/projects/${encodeURIComponent(project)}/branches`, { name });
  }

  deleteBranch(project: string, name: string): Promise<{ ok: boolean }> {
    return this.req(`/projects/${encodeURIComponent(project)}/branches/${encodeURIComponent(name)}`, { method: "DELETE" });
  }

  stop(project: string, name: string): Promise<Branch> {
    return this.post(`/projects/${encodeURIComponent(project)}/branches/${encodeURIComponent(name)}/stop`);
  }

  start(project: string, name: string): Promise<Branch> {
    return this.post(`/projects/${encodeURIComponent(project)}/branches/${encodeURIComponent(name)}/start`);
  }
}
