import { LOCAL_ROLE, LOCAL_PASSWORD } from "./compute-spec";

const auth = `${LOCAL_ROLE}:${LOCAL_PASSWORD}`;

export function primaryUrl(sniHost: string, proxyPort: number): string {
  return `postgres://${auth}@${sniHost}:${proxyPort}/postgres?sslmode=require`;
}
export function directUrl(directPort: number): string {
  return `postgres://${auth}@localhost:${directPort}/postgres`;
}
