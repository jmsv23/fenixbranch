export interface Config {
  proxyPort: number; baseDomain: string; directPortMin: number; directPortMax: number;
  apiPort: number; imageTag: string; dbPath: string; pageserverUrl: string;
}
function num(v: string | undefined, d: number): number { return v === undefined ? d : Number(v); }
export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const imageTag = env.NEON_IMAGE_TAG;
  if (!imageTag) throw new Error("NEON_IMAGE_TAG is required");
  const directPortMin = num(env.NEON_DIRECT_PORT_MIN, 54320);
  const directPortMax = num(env.NEON_DIRECT_PORT_MAX, 54999);
  if (directPortMin >= directPortMax) throw new Error("invalid direct port range");
  return {
    proxyPort: num(env.NEON_PROXY_PORT, 5432),
    baseDomain: env.NEON_BASE_DOMAIN ?? "jmfenix.localhost",
    directPortMin, directPortMax,
    apiPort: num(env.NEON_API_PORT, 4000),
    imageTag,
    dbPath: env.NEON_DB_PATH ?? "controlplane/data/state.db",
    pageserverUrl: env.NEON_PAGESERVER_URL ?? "http://pageserver:9898",
  };
}
