import { Pool } from "pg";
import { env } from "./env";
import { Deploy, Log, Commit } from "./types";

// --- DB Connection -----------------------------------------------------------

export const db = new Pool({
  connectionString: env.DATABASE_URL,
});

// --- DB Init -----------------------------------------------------------------

export async function initDb(): Promise<void> {
  await db.query(`
    CREATE TABLE IF NOT EXISTS commits (
      id            SERIAL PRIMARY KEY,
      commit_sha    TEXT    NOT NULL UNIQUE,
      commit_repo   TEXT    NOT NULL,
      commit_branch TEXT    NOT NULL,
      message       TEXT    NOT NULL,
      timestamp     BIGINT  NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_commits_repo ON commits(commit_repo);

    CREATE TABLE IF NOT EXISTS deploys (
      id          SERIAL  PRIMARY KEY,
      repo        TEXT    NOT NULL,
      branch      TEXT    NOT NULL,
      commit_sha  TEXT    NOT NULL UNIQUE,
      status      TEXT    NOT NULL,
      created_at  BIGINT  DEFAULT NULL,
      started_at  BIGINT  DEFAULT NULL,
      finished_at BIGINT  DEFAULT NULL
    );

    CREATE TABLE IF NOT EXISTS logs (
      id          SERIAL  PRIMARY KEY,
      deploy_id   INTEGER NOT NULL REFERENCES deploys(id) ON DELETE CASCADE,
      line        TEXT    NOT NULL,
      logged_at   BIGINT  NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW())::BIGINT
    );

    CREATE INDEX IF NOT EXISTS idx_logs_deploy_id ON logs(deploy_id);
  `);
}

// --- Deploys -----------------------------------------------------------------

export async function createDeploy(deploy: Deploy): Promise<Deploy> {
  try {
    const { rows } = await db.query<Deploy>(
      `INSERT INTO deploys (repo, branch, commit_sha, status, created_at, started_at, finished_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        deploy.repo,
        deploy.branch,
        deploy.commit_sha,
        deploy.status,
        deploy.created_at,
        deploy.started_at,
        deploy.finished_at,
      ],
    );
    return rows[0];
  } catch (err: any) {
    // PostgreSQL unique violation error code
    if (err?.code === "23505") {
      throw Object.assign(
        new Error(
          `A deploy with commit SHA "${deploy.commit_sha}" already exists.`,
        ),
        { code: "DUPLICATE_COMMIT_SHA" },
      );
    }
    throw err;
  }
}

export async function getAllDeploys(): Promise<Deploy[]> {
  const { rows } = await db.query<Deploy>(
    `SELECT * FROM deploys ORDER BY created_at DESC`,
  );
  return rows;
}

export async function getDeployById(id: number): Promise<Deploy | undefined> {
  const { rows } = await db.query<Deploy>(
    `SELECT * FROM deploys WHERE id = $1`,
    [id],
  );
  return rows[0];
}

export async function getDeploysByName(name: string): Promise<Deploy[]> {
  const { rows } = await db.query<Deploy>(
    `SELECT * FROM deploys WHERE repo = $1`,
    [name],
  );
  return rows;
}

export async function updateDeployStatus(
  id: number,
  status: string,
  finished_at: number | null,
): Promise<void> {
  await db.query(
    `UPDATE deploys SET status = $1, finished_at = $2 WHERE id = $3`,
    [status, finished_at, id],
  );
}

// --- Logs --------------------------------------------------------------------

export async function createLog(
  deploy_id: number,
  line: string,
  logged_at: number,
): Promise<Log> {
  const { rows } = await db.query<Log>(
    `INSERT INTO logs (deploy_id, line, logged_at) VALUES ($1, $2, $3) RETURNING *`,
    [deploy_id, line, logged_at],
  );
  return rows[0];
}

export async function getAllLogs(): Promise<Log[]> {
  const { rows } = await db.query<Log>(
    `SELECT * FROM logs ORDER BY logged_at DESC`,
  );
  return rows;
}

export async function getLogsByDeployId(deploy_id: number): Promise<Log[]> {
  const { rows } = await db.query<Log>(
    `SELECT * FROM logs WHERE deploy_id = $1`,
    [deploy_id],
  );
  return rows;
}

// --- Commits -----------------------------------------------------------------

export async function createCommit(commit: Omit<Commit, "id">): Promise<void> {
  await db.query(
    `INSERT INTO commits (commit_sha, commit_repo, commit_branch, message, timestamp)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (commit_sha) DO NOTHING`,
    [
      commit.commit_sha,
      commit.commit_repo,
      commit.commit_branch,
      commit.message,
      commit.timestamp,
    ],
  );
}

export async function getAllCommits(): Promise<Commit[]> {
  const { rows } = await db.query<Commit>(
    `SELECT * FROM commits ORDER BY timestamp DESC`,
  );
  return rows;
}

export async function getCommitsByRepo(repo: string): Promise<Commit[]> {
  const { rows } = await db.query<Commit>(
    `SELECT * FROM commits WHERE commit_repo = $1 ORDER BY timestamp DESC`,
    [repo],
  );
  return rows;
}
