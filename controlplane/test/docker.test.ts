import { test, expect } from "bun:test";
import { ComputeManager, isPgReady } from "../src/docker";
import { buildComputeSpec } from "../src/compute-spec";

function fakeDockerode() {
  const created: any[] = [];
  const started: string[] = [];
  const listArgs: any[] = [];
  const docker: any = {
    created,
    started,
    listArgs,
    createContainer: async (opts: any) => {
      created.push(opts);
      return { id: "container-abc", start: async () => { started.push("container-abc"); } };
    },
    listContainers: async (opts: any) => {
      listArgs.push(opts);
      return [{ Id: "found-1", Labels: { "neon.endpoint": "ep-p-feat" } }];
    },
    getContainer: (id: string) => ({
      stop: async () => { started.push(`stop:${id}`); },
      remove: async () => { started.push(`remove:${id}`); },
    }),
  };
  return docker;
}

const SPEC = buildComputeSpec({
  tenantId: "t1", timelineId: "tl1",
  pageserverConnstring: "postgresql://no_user@pageserver:6400",
  safekeeperConnstrings: ["safekeeper:5454"],
});

test("spawn builds correct container options", async () => {
  const docker = fakeDockerode();
  const cm = new ComputeManager(docker, { imageTag: "TAG1", network: "fenixbranch-net" });
  const id = await cm.spawn({
    endpointId: "ep-p-feat",
    sniHost: "ep-p-feat.jmfenix.localhost",
    directPort: 54321,
    spec: SPEC,
  });
  expect(id).toBe("container-abc");
  expect(docker.started).toContain("container-abc"); // container was started

  const opts = docker.created[0];
  expect(opts.Image).toBe("neondatabase/compute-node-v16:TAG1");
  // Direct port published on loopback -> container 55433
  expect(opts.HostConfig.PortBindings["55433/tcp"]).toEqual([{ HostIp: "127.0.0.1", HostPort: "54321" }]);
  // Joined the neon network with an alias matching the endpoint id
  expect(opts.NetworkingConfig.EndpointsConfig["fenixbranch-net"].Aliases).toContain("ep-p-feat");
  // Traefik TCP routing labels
  const L = opts.Labels;
  expect(L["traefik.enable"]).toBe("true");
  expect(L["traefik.tcp.routers.ep-p-feat.rule"]).toBe("HostSNI(`ep-p-feat.jmfenix.localhost`)");
  expect(L["traefik.tcp.routers.ep-p-feat.tls"]).toBe("true");
  expect(L["traefik.tcp.routers.ep-p-feat.entrypoints"]).toBe("postgres");
  expect(L["traefik.tcp.services.ep-p-feat.loadbalancer.server.port"]).toBe("55433");
  // Reconciliation lookup label
  expect(L["neon.endpoint"]).toBe("ep-p-feat");
  // ComputeConfig delivered via env (portable when control plane itself is containerized)
  const cfgEnv = (opts.Env as string[]).find((e) => e.startsWith("COMPUTE_CONFIG="))!;
  const cfg = JSON.parse(cfgEnv.slice("COMPUTE_CONFIG=".length));
  expect(cfg.spec.tenant_id).toBe("t1");
  expect(cfg.compute_ctl_config).toBeDefined();
  // compute_ctl invoked with the required flags (no --spec-path in this version)
  const cmd = (opts.Cmd as string[]).join(" ");
  expect(cmd).toContain("compute_ctl");
  expect(cmd).toContain("--compute-id ep-p-feat");
  expect(cmd).toContain("-c /tmp/compute-config.json");
});

test("findByEndpoint returns id via label filter", async () => {
  const docker = fakeDockerode();
  const cm = new ComputeManager(docker, { imageTag: "TAG1", network: "fenixbranch-net" });
  const found = await cm.findByEndpoint("ep-p-feat");
  expect(found).toBe("found-1");
  // filters on the neon.endpoint label
  expect(JSON.stringify(docker.listArgs[0])).toContain("neon.endpoint=ep-p-feat");
});

test("findByEndpoint returns null when none", async () => {
  const docker: any = { listContainers: async () => [] };
  const cm = new ComputeManager(docker, { imageTag: "TAG1", network: "fenixbranch-net" });
  expect(await cm.findByEndpoint("nope")).toBeNull();
});

test("isPgReady is false for a closed port", async () => {
  // Port in the ephemeral range that nothing is listening on.
  expect(await isPgReady("127.0.0.1", 59999, 300)).toBe(false);
});

test("waitPgReady throws on timeout when the compute host is unreachable", async () => {
  const cm = new ComputeManager({} as any, { imageTag: "x", network: "fenixbranch-net" });
  // No compute is listening on :55433 at this host.
  await expect(cm.waitPgReady("127.0.0.1", 400)).rejects.toThrow(/not ready/);
});
