import { test, expect } from "bun:test";
import { seedMain } from "../src/seed";

type Call = { image: string; cmd: string[]; opts: any };

function fakeRunner(exitCode = 0, stderr = "") {
  const calls: Call[] = [];
  const runContainer = async (image: string, cmd: string[], opts: any) => {
    calls.push({ image, cmd, opts });
    return { exitCode, stderr };
  };
  return { calls, runContainer };
}

test("no-op when neither option set", async () => {
  const { calls, runContainer } = fakeRunner();
  await seedMain({ targetDirectPort: 54320, runContainer });
  expect(calls.length).toBe(0);
});

test("fromDump runs psql -f against host.docker.internal:port", async () => {
  const { calls, runContainer } = fakeRunner();
  await seedMain({ targetDirectPort: 54320, fromDump: "/data/seed.sql", runContainer });
  expect(calls.length).toBe(1);
  expect(calls[0].image).toContain("postgres");
  const joined = calls[0].cmd.join(" ");
  expect(joined).toContain("psql");
  expect(joined).toContain("host.docker.internal");
  expect(joined).toContain("54320");
});

test("fromUrl runs a pg_dump | psql pipeline", async () => {
  const { calls, runContainer } = fakeRunner();
  await seedMain({ targetDirectPort: 54320, fromUrl: "postgres://u@h:5432/db", runContainer });
  expect(calls.length).toBe(1);
  const joined = calls[0].cmd.join(" ");
  expect(joined).toContain("pg_dump");
  expect(joined).toContain("psql");
});

test("throws on non-zero exit with stderr", async () => {
  const { runContainer } = fakeRunner(1, "connection refused");
  await expect(seedMain({ targetDirectPort: 54320, fromDump: "/x.sql", runContainer }))
    .rejects.toThrow(/connection refused/);
});
