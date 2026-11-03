#!/usr/bin/env bun
import { ApiClient, type Branch } from "./api";

const API_URL = process.env.NEON_API_URL ?? "http://127.0.0.1:4000";

const USAGE = `FenixBranch — local PostgreSQL database branching

Usage:
  fenixbranch init <project> [--from-dump <path>] [--from-url <url>]
  fenixbranch branch <project> <branch>
  fenixbranch ls [project]
  fenixbranch url <project> <branch>
  fenixbranch stop <project> <branch>
  fenixbranch start <project> <branch>
  fenixbranch rm <project> [branch]
  fenixbranch doctor

Env:
  NEON_API_URL   control-plane API base URL (default ${API_URL})
`;

function parseFlags(args: string[]): { positionals: string[]; flags: Record<string, string> } {
  const positionals: string[] = [];
  const flags: Record<string, string> = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith("--")) {
      flags[a.slice(2)] = args[++i] ?? "";
    } else {
      positionals.push(a);
    }
  }
  return { positionals, flags };
}

function printBranch(b: Branch): void {
  console.log(`  ${b.name}  [${b.status}]`);
  console.log(`    primary (SNI): ${b.primaryUrl}`);
  console.log(`    direct:        ${b.directUrl}`);
}

async function main(argv: string[]): Promise<number> {
  const { positionals, flags } = parseFlags(argv);
  const [cmd, ...rest] = positionals;
  const api = new ApiClient(API_URL);

  switch (cmd) {
    case undefined:
    case "help":
    case "-h":
    case "--help":
      console.log(USAGE);
      return 0;

    case "init": {
      const [project] = rest;
      if (!project) throw new Error("usage: fenixbranch init <project> [--from-dump <path>] [--from-url <url>]");
      console.log(`Provisioning project "${project}" (this pulls up a compute for main)…`);
      const p = await api.initProject(project, { fromDump: flags["from-dump"], fromUrl: flags["from-url"] });
      console.log(`Project "${p.name}" ready:`);
      for (const b of p.branches) printBranch(b);
      return 0;
    }

    case "branch": {
      const [project, branch] = rest;
      if (!project || !branch) throw new Error("usage: fenixbranch branch <project> <branch>");
      console.log(`Cutting branch "${branch}" from ${project}/main…`);
      const b = await api.createBranch(project, branch);
      console.log(`Branch "${b.name}" ready:`);
      printBranch(b);
      return 0;
    }

    case "ls": {
      const [project] = rest;
      if (project) {
        const p = await api.getProject(project);
        console.log(`${p.name}:`);
        for (const b of p.branches) printBranch(b);
      } else {
        const projects = await api.listProjects();
        if (!projects.length) console.log("(no projects)");
        for (const p of projects) console.log(p.name);
      }
      return 0;
    }

    case "url": {
      const [project, branch] = rest;
      if (!project || !branch) throw new Error("usage: fenixbranch url <project> <branch>");
      const p = await api.getProject(project);
      const b = p.branches.find((x) => x.name === branch);
      if (!b) throw new Error(`branch ${branch} not found in ${project}`);
      printBranch(b);
      return 0;
    }

    case "stop": {
      const [project, branch] = rest;
      if (!project || !branch) throw new Error("usage: fenixbranch stop <project> <branch>");
      const b = await api.stop(project, branch);
      console.log(`Stopped ${project}/${b.name} [${b.status}]`);
      return 0;
    }

    case "start": {
      const [project, branch] = rest;
      if (!project || !branch) throw new Error("usage: fenixbranch start <project> <branch>");
      const b = await api.start(project, branch);
      console.log(`Started ${project}/${b.name}:`);
      printBranch(b);
      return 0;
    }

    case "rm": {
      const [project, branch] = rest;
      if (!project) throw new Error("usage: fenixbranch rm <project> [branch]");
      if (branch) {
        await api.deleteBranch(project, branch);
        console.log(`Removed branch ${project}/${branch}`);
      } else {
        await api.deleteProject(project);
        console.log(`Removed project ${project}`);
      }
      return 0;
    }

    case "doctor": {
      const { runDoctorCli } = await import("./doctor");
      return runDoctorCli(API_URL);
    }

    default:
      console.error(`unknown command: ${cmd}\n`);
      console.error(USAGE);
      return 2;
  }
}

main(process.argv.slice(2))
  .then((code) => process.exit(code))
  .catch((e) => {
    console.error(`error: ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  });
