// Pageserver management API client.
// Exact paths/bodies/fields are per docs/neon-contracts.md (pinned tag 17411840350),
// NOT guessed. Neon IDs are 32 lowercase hex chars with NO dashes.

const PG_VERSION = 16;

/** Neon tenant/timeline IDs are 32 hex chars, no dashes (unlike a UUID). */
export function neonId(): string {
  return crypto.randomUUID().replace(/-/g, "");
}

export class PageserverClient {
  constructor(
    private baseUrl: string,
    private fetchFn: typeof fetch = fetch,
  ) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
  }

  private async req(path: string, init?: RequestInit): Promise<Response> {
    const res = await this.fetchFn(`${this.baseUrl}${path}`, init);
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`pageserver ${init?.method ?? "GET"} ${path} -> ${res.status}: ${body}`);
    }
    return res;
  }

  /** Polls GET /v1/status until it returns 200, or throws after timeoutMs. */
  async waitHealthy(timeoutMs = 60_000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    let lastErr: unknown;
    for (;;) {
      try {
        const res = await this.fetchFn(`${this.baseUrl}/v1/status`);
        if (res.ok) return;
        lastErr = new Error(`status ${res.status}`);
      } catch (e) {
        lastErr = e;
      }
      if (Date.now() >= deadline) throw new Error(`pageserver not healthy within ${timeoutMs}ms: ${lastErr}`);
      await new Promise((r) => setTimeout(r, 500));
    }
  }

  /**
   * Creates/attaches a tenant via PUT /v1/tenant/{id}/location_config.
   * Returns the client-generated tenant id.
   */
  async createTenant(): Promise<string> {
    const tenantId = neonId();
    await this.req(`/v1/tenant/${tenantId}/location_config`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "AttachedSingle", generation: 1, tenant_conf: {} }),
    });
    return tenantId;
  }

  /**
   * Creates a timeline. With opts.ancestorTimelineId it becomes a branch of that timeline.
   * Returns the created timeline id.
   */
  async createTimeline(tenantId: string, opts?: { ancestorTimelineId?: string }): Promise<string> {
    const timelineId = neonId();
    const body: Record<string, unknown> = { new_timeline_id: timelineId, pg_version: PG_VERSION };
    if (opts?.ancestorTimelineId) body.ancestor_timeline_id = opts.ancestorTimelineId;
    const res = await this.req(`/v1/tenant/${tenantId}/timeline/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = (await res.json()) as { timeline_id: string };
    return json.timeline_id;
  }

  async deleteTimeline(tenantId: string, timelineId: string): Promise<void> {
    await this.req(`/v1/tenant/${tenantId}/timeline/${timelineId}`, { method: "DELETE" });
  }

  async deleteTenant(tenantId: string): Promise<void> {
    await this.req(`/v1/tenant/${tenantId}`, { method: "DELETE" });
  }
}
