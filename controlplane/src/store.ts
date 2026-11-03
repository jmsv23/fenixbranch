import { Database } from "bun:sqlite";

export type BranchStatus = "provisioning" | "ready" | "stopped" | "error";

export interface ProjectRow {
  name: string;
  tenantId: string;
  mainTimelineId: string;
  createdAt: string;
}

export interface BranchRow {
  id: string;
  project: string;
  name: string;
  timelineId: string;
  containerId: string | null;
  directPort: number;
  sniHost: string;
  status: BranchStatus;
  createdAt: string;
}

interface ProjectDbRow {
  name: string;
  tenant_id: string;
  main_timeline_id: string;
  created_at: string;
}

interface BranchDbRow {
  id: string;
  project: string;
  name: string;
  timeline_id: string;
  container_id: string | null;
  direct_port: number;
  sni_host: string;
  status: string;
  created_at: string;
}

function toProject(r: ProjectDbRow): ProjectRow {
  return { name: r.name, tenantId: r.tenant_id, mainTimelineId: r.main_timeline_id, createdAt: r.created_at };
}

function toBranch(r: BranchDbRow): BranchRow {
  return {
    id: r.id,
    project: r.project,
    name: r.name,
    timelineId: r.timeline_id,
    containerId: r.container_id,
    directPort: r.direct_port,
    sniHost: r.sni_host,
    status: r.status as BranchStatus,
    createdAt: r.created_at,
  };
}

export class Store {
  private db: Database;

  constructor(path: string) {
    this.db = new Database(path);
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS projects (
        name             TEXT PRIMARY KEY,
        tenant_id        TEXT NOT NULL,
        main_timeline_id TEXT NOT NULL,
        created_at       TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS branches (
        id           TEXT PRIMARY KEY,
        project      TEXT NOT NULL REFERENCES projects(name) ON DELETE CASCADE,
        name         TEXT NOT NULL,
        timeline_id  TEXT NOT NULL,
        container_id TEXT,
        direct_port  INTEGER NOT NULL,
        sni_host     TEXT NOT NULL,
        status       TEXT NOT NULL,
        created_at   TEXT NOT NULL,
        UNIQUE (project, name)
      );
    `);
  }

  createProject(p: { name: string; tenantId: string; mainTimelineId: string }): void {
    this.db
      .query("INSERT INTO projects (name, tenant_id, main_timeline_id, created_at) VALUES (?, ?, ?, ?)")
      .run(p.name, p.tenantId, p.mainTimelineId, new Date().toISOString());
  }

  getProject(name: string): ProjectRow | null {
    const r = this.db.query("SELECT * FROM projects WHERE name = ?").get(name) as ProjectDbRow | null;
    return r ? toProject(r) : null;
  }

  listProjects(): ProjectRow[] {
    const rows = this.db.query("SELECT * FROM projects ORDER BY created_at").all() as ProjectDbRow[];
    return rows.map(toProject);
  }

  deleteProject(name: string): void {
    this.db.query("DELETE FROM projects WHERE name = ?").run(name);
  }

  createBranch(b: BranchRow): void {
    this.db
      .query(
        `INSERT INTO branches (id, project, name, timeline_id, container_id, direct_port, sni_host, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(b.id, b.project, b.name, b.timelineId, b.containerId, b.directPort, b.sniHost, b.status, b.createdAt);
  }

  getBranch(project: string, name: string): BranchRow | null {
    const r = this.db
      .query("SELECT * FROM branches WHERE project = ? AND name = ?")
      .get(project, name) as BranchDbRow | null;
    return r ? toBranch(r) : null;
  }

  listBranches(project: string): BranchRow[] {
    const rows = this.db
      .query("SELECT * FROM branches WHERE project = ? ORDER BY created_at")
      .all(project) as BranchDbRow[];
    return rows.map(toBranch);
  }

  updateBranchStatus(id: string, status: BranchStatus, containerId?: string | null): void {
    if (containerId === undefined) {
      this.db.query("UPDATE branches SET status = ? WHERE id = ?").run(status, id);
    } else {
      this.db.query("UPDATE branches SET status = ?, container_id = ? WHERE id = ?").run(status, containerId, id);
    }
  }

  deleteBranch(id: string): void {
    this.db.query("DELETE FROM branches WHERE id = ?").run(id);
  }

  usedDirectPorts(): number[] {
    const rows = this.db.query("SELECT direct_port FROM branches").all() as { direct_port: number }[];
    return rows.map((r) => r.direct_port);
  }
}
