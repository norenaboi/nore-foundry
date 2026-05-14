import { Pool } from "pg";
import { env } from "./env";
import { Audit } from "./types";

// --- DB Connection -----------------------------------------------------------

export const db = new Pool({
  connectionString: env.DATABASE_URL,
});

// --- DB Init -----------------------------------------------------------------
