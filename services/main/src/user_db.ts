import { Pool } from "pg";
import bcrypt from "bcrypt";
import { env } from "./env";
import { User, Login } from "./types";

// --- DB Connection -----------------------------------------------------------

export const db = new Pool({
  connectionString: env.DATABASE_URL,
});

// --- DB Init -----------------------------------------------------------------

export async function initDb(): Promise<void> {
  await db.query(`
    CREATE TABLE IF NOT EXISTS users (
      id         SERIAL PRIMARY KEY,
      username   TEXT    NOT NULL UNIQUE,
      password   TEXT    NOT NULL,
      role       TEXT    NOT NULL DEFAULT 'user',
      created_at BIGINT  NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW())::BIGINT
    );

    -- Add role column to existing tables that predate this migration
    ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user';

    CREATE TABLE IF NOT EXISTS logins (
      id               SERIAL PRIMARY KEY,
      user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      username         TEXT    NOT NULL,
      login_at         BIGINT  NOT NULL DEFAULT EXTRACT(EPOCH FROM NOW())::BIGINT
    );

    CREATE INDEX IF NOT EXISTS idx_logins_user_id ON logins(user_id);
  `);

  await seedAdminUser();
}

async function seedAdminUser(): Promise<void> {
  const password = env.PASSWORD;
  if (!password) {
    console.warn("[DB] WARNING: PASSWORD env var is not set — skipping admin seed.");
    return;
  }

  const existing = await getUserByUsername("admin");
  if (existing) {
    return; // Admin already exists, nothing to do.
  }

  const hash = await bcrypt.hash(password, 12);
  await db.query(
    `INSERT INTO users (username, password, role) VALUES ($1, $2, $3)`,
    ["admin", hash, "admin"],
  );
  console.log("[DB] Admin user seeded.");
}

// --- Helpers -----------------------------------------------------------------

export async function createUser(
  username: string,
  password: string,
  role: string = "user",
): Promise<User> {
  try {
    const result = await db.query<User>(
      `INSERT INTO users (username, password, role) VALUES ($1, $2, $3) RETURNING *`,
      [username, password, role],
    );
    return result.rows[0];
  } catch (err: any) {
    if (err?.code === "23505") {
      throw Object.assign(new Error(`A user with "${username}" already exists.`), {
        code: "DUPLICATE_USERNAME",
      });
    }
    throw err;
  }
}

export async function editUser(
  id: number,
  username?: string,
  password?: string,
): Promise<User> {
  const existing = await getUserById(id);
  if (!existing)
    throw Object.assign(new Error("User not found"), { status: 404 });

  const result = await db.query<User>(
    `UPDATE users SET username = $1, password = $2 WHERE id = $3 RETURNING *`,
    [username ?? existing.username, password ?? existing.password, id],
  );
  return result.rows[0];
}

export async function deleteUser(id: number): Promise<boolean> {
  const result = await db.query(`DELETE FROM users WHERE id = $1`, [id]);
  return (result.rowCount ?? 0) > 0;
}

export async function getAllUsers(): Promise<User[]> {
  const result = await db.query<User>(
    `SELECT * FROM users ORDER BY created_at DESC`,
  );
  return result.rows;
}

export async function getUserById(
  id: number,
): Promise<User | undefined> {
  const result = await db.query<User>(
    `SELECT * FROM users WHERE id = $1`,
    [id],
  );
  return result.rows[0];
}

export async function getUserByUsername(
  username: string,
): Promise<User | undefined> {
  const result = await db.query<User>(
    `SELECT * FROM users WHERE username = $1`,
    [username],
  );
  return result.rows[0];
}

export async function recordLogin(
  user_id: number,
  username: string,
): Promise<void> {
  await db.query(
    `INSERT INTO logins (user_id, username)
     VALUES ($1, $2)`,
    [user_id, username],
  );
}

export async function getAllLogins(user_id: number): Promise<Login[]> {
  const result = await db.query<Login>(
    `SELECT * FROM logins WHERE user_id = $1`,
    [user_id],
  );
  return result.rows;
}
