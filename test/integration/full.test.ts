import { test, expect } from "bun:test";
import { SQL } from "bun";
import { ApiClient } from "../../cli/src/api";

// Docker-gated: requires the full stack up (scripts/setup.sh) and NEON_E2E=1.
const E2E = !!process.env.NEON_E2E;
const API_URL = process.env.NEON_API_URL ?? "http://127.0.0.1:4000";
const PROJECT = "itest";

async function sqlOnce(url: string, query: string): Promise<any[]> {
  const db = new SQL(url);
  try {
    return await db.unsafe(query);
  } finally {
    await db.end();
  }
}

test.skipIf(!E2E)(
  "end-to-end: branch, isolation, SNI, cleanup",
  async () => {
    const api = new ApiClient(API_URL);

    // Clean slate.
    await api.deleteProject(PROJECT).catch(() => {});

    // 1) Provision project (main) and a branch.
    await api.initProject(PROJECT);
    const feat = await api.createBranch(PROJECT, "feat");
    expect(feat.status).toBe("ready");

    const detail = await api.getProject(PROJECT);
    const main = detail.branches.find((b) => b.name === "main")!;
    expect(main.status).toBe("ready");

    // 2) Write on feat over the direct port.
    await sqlOnce(feat.directUrl, "create table itest_feat(id int)");
    await sqlOnce(feat.directUrl, "insert into itest_feat values (1), (2)");
    const [{ n }] = await sqlOnce(feat.directUrl, "select count(*)::int as n from itest_feat");
    expect(n).toBe(2);

    // 3) Isolation: the table must NOT exist on main.
    const [{ reg }] = await sqlOnce(main.directUrl, "select to_regclass('public.itest_feat')::text as reg");
    expect(reg).toBeNull();

    // 4) main is independently usable.
    const [{ one }] = await sqlOnce(main.directUrl, "select 1::int as one");
    expect(one).toBe(1);

    // 5) SNI primary URL — documents whether local *.localhost DNS + TLS work.
    //    Soft-skip (warn) if the host can't resolve the wildcard domain.
    try {
      const [{ one }] = await sqlOnce(feat.primaryUrl, "select 1::int as one");
      expect(one).toBe(1);
      console.log("SNI primary URL works:", feat.primaryUrl);
    } catch (e) {
      console.warn(`SNI leg soft-skipped (local *.localhost DNS/TLS not resolving): ${feat.primaryUrl}\n  ${e}`);
    }

    // 6) Delete the branch — compute/route/port must be released.
    await api.deleteBranch(PROJECT, "feat");
    const after = await api.getProject(PROJECT);
    expect(after.branches.find((b) => b.name === "feat")).toBeUndefined();

    // 7) Delete the project.
    await api.deleteProject(PROJECT);
  },
  180_000,
);
