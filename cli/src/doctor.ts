import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { lookup } from "node:dns/promises";
import { X509Certificate } from "node:crypto";
import Dockerode from "dockerode";

export interface CheckResult {
  ok: boolean;
  fix?: string;
  detail?: string;
}
export type Check = () => Promise<CheckResult>;

export interface DoctorDeps {
  checkDocker: Check;
  checkImages: Check;
  checkPorts: Check;
  checkCert: Check;
  checkApi: Check;
  resolveBaseDomain: Check;
}

export interface DoctorReport {
  checks: { name: string; ok: boolean; fix?: string; detail?: string }[];
  ok: boolean;
}

const ORDER: (keyof DoctorDeps)[] = ["checkDocker", "checkImages", "checkPorts", "checkCert", "checkApi", "resolveBaseDomain"];
const LABEL: Record<keyof DoctorDeps, string> = {
  checkDocker: "docker",
  checkImages: "images",
  checkPorts: "ports",
  checkCert: "cert",
  checkApi: "api",
  resolveBaseDomain: "baseDomain",
};

export async function runDoctor(deps: DoctorDeps): Promise<DoctorReport> {
  const checks: DoctorReport["checks"] = [];
  for (const key of ORDER) {
    const r = await deps[key]().catch((e) => ({ ok: false, fix: String(e) }) as CheckResult);
    checks.push({ name: LABEL[key], ok: r.ok, fix: r.fix, detail: r.detail });
  }
  return { checks, ok: checks.every((c) => c.ok) };
}

// ---- Real checks ----

function portFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const srv = createServer();
    srv.once("error", () => resolve(false));
    srv.once("listening", () => srv.close(() => resolve(true)));
    srv.listen(port, "127.0.0.1");
  });
}

export function realDeps(apiUrl: string): DoctorDeps {
  const docker = new Dockerode();
  const tag = process.env.NEON_IMAGE_TAG ?? "";
  const proxyPort = Number(process.env.NEON_PROXY_PORT ?? 5432);
  const baseDomain = process.env.NEON_BASE_DOMAIN ?? "jmfenix.localhost";

  return {
    checkDocker: async () => {
      try {
        await docker.ping();
        return { ok: true };
      } catch {
        return { ok: false, fix: "start Docker (the daemon is not reachable)" };
      }
    },
    checkImages: async () => {
      if (!tag) return { ok: false, fix: "set NEON_IMAGE_TAG (see .env.example)" };
      const images = await docker.listImages();
      const tags = new Set(images.flatMap((i) => i.RepoTags ?? []));
      const need = [`neondatabase/neon:${tag}`, `neondatabase/compute-node-v16:${tag}`, "traefik:v3.1"];
      const missing = need.filter((n) => !tags.has(n));
      return missing.length
        ? { ok: false, fix: `docker pull ${missing.join(" ")}`, detail: `missing: ${missing.join(", ")}` }
        : { ok: true };
    },
    checkPorts: async () => {
      return (await portFree(proxyPort))
        ? { ok: true }
        : { ok: false, fix: `free port ${proxyPort} or set NEON_PROXY_PORT to an open port` };
    },
    checkCert: async () => {
      const cert = "traefik/tls/cert.pem";
      if (!existsSync(cert)) return { ok: false, fix: "run: bash scripts/gen-cert.sh" };
      try {
        const x = new X509Certificate(readFileSync(cert));
        if (new Date(x.validTo).getTime() < Date.now())
          return { ok: false, fix: "cert expired — rm traefik/tls/* && bash scripts/gen-cert.sh" };
        return { ok: true, detail: `valid until ${x.validTo}` };
      } catch (e) {
        return { ok: false, fix: "regenerate cert: rm traefik/tls/* && bash scripts/gen-cert.sh" };
      }
    },
    checkApi: async () => {
      try {
        const res = await fetch(`${apiUrl}/health`);
        return res.ok ? { ok: true } : { ok: false, fix: "control plane not healthy — check `docker compose logs controlplane`" };
      } catch {
        return { ok: false, fix: `control plane unreachable at ${apiUrl} — run: docker compose up -d` };
      }
    },
    resolveBaseDomain: async () => {
      try {
        await lookup(`probe.${baseDomain}`);
        return { ok: true };
      } catch {
        return {
          ok: false,
          fix:
            `*.${baseDomain} does not resolve. The direct port still works. For SNI URLs, ` +
            `add a wildcard to /etc/hosts or run dnsmasq (e.g. address=/${baseDomain}/127.0.0.1).`,
        };
      }
    },
  };
}

export async function runDoctorCli(apiUrl: string): Promise<number> {
  const report = await runDoctor(realDeps(apiUrl));
  for (const c of report.checks) {
    console.log(`${c.ok ? "✓" : "✗"} ${c.name}${c.detail ? `  (${c.detail})` : ""}`);
    if (!c.ok && c.fix) console.log(`    fix: ${c.fix}`);
  }
  console.log(report.ok ? "\nAll checks passed." : "\nSome checks failed — see fixes above.");
  return report.ok ? 0 : 1;
}
