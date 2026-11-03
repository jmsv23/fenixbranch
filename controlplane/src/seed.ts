// Seeds a freshly-provisioned `main` compute from a SQL dump file or an
// upstream Postgres URL, using a throwaway `postgres:16` container so the
// client tools (psql/pg_dump) always match. The container runner is injected
// so this module is unit-testable without Docker.

export interface RunContainerOpts {
  binds?: string[];
  env?: string[];
}

export type RunContainerFn = (
  image: string,
  cmd: string[],
  opts: RunContainerOpts,
) => Promise<{ exitCode: number; stderr: string }>;

export interface SeedArgs {
  targetDirectPort: number;
  fromDump?: string;
  fromUrl?: string;
  runContainer: RunContainerFn;
}

const SEED_IMAGE = "postgres:16";

export async function seedMain(a: SeedArgs): Promise<void> {
  if (!a.fromDump && !a.fromUrl) return; // empty branch — nothing to seed

  // The compute is published on the host loopback; the throwaway container
  // reaches it via host.docker.internal.
  const target = `postgres://postgres@host.docker.internal:${a.targetDirectPort}/postgres`;

  let cmd: string[];
  const opts: RunContainerOpts = { env: ["PGCONNECT_TIMEOUT=10"] };

  if (a.fromDump) {
    opts.binds = [`${a.fromDump}:/seed.sql:ro`];
    cmd = ["sh", "-c", `psql "${target}" -v ON_ERROR_STOP=1 -f /seed.sql`];
  } else {
    // fromUrl: stream the upstream database straight into the target.
    cmd = ["sh", "-c", `pg_dump "${a.fromUrl}" | psql "${target}" -v ON_ERROR_STOP=1`];
  }

  const { exitCode, stderr } = await a.runContainer(SEED_IMAGE, cmd, opts);
  if (exitCode !== 0) {
    throw new Error(`seed failed (exit ${exitCode}): ${stderr}`);
  }
}
