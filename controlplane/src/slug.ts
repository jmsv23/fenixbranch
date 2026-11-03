export function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
export function endpointId(project: string, branch: string, hash?: string): string {
  return ["ep", slugify(project), slugify(branch), hash].filter(Boolean).join("-");
}
export function sniHost(endpointId: string, baseDomain: string): string {
  return `${endpointId}.${baseDomain}`;
}
