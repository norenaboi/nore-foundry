import fs from "fs";
import dotenv from "dotenv";
import path from "path";

function findEnvFile(dir: string): string | null {
  const candidate = path.join(dir, ".env");
  if (fs.existsSync(candidate)) return candidate;
  const parent = path.dirname(dir);
  if (parent === dir) return null;
  return findEnvFile(parent);
}

const ENV_DIR = findEnvFile(__dirname) ?? ".env";
const envFile = fs.existsSync(ENV_DIR) ? fs.readFileSync(ENV_DIR) : Buffer.alloc(0);
export const env = dotenv.parse(envFile);

if (!env.PASSWORD) {
  console.error("FATAL: PASSWORD is not set in the environment.");
  process.exit(1);
}
if (env.PASSWORD.trim().length < 16) {
  console.error("FATAL: PASSWORD is set too short. Make sure it is at least 16 characters long.");
  process.exit(1);
}
if (!env.JWT_SECRET) {
  console.error("FATAL: JWT_SECRET is not set in the environment.");
  process.exit(1);
}
if (env.JWT_SECRET.trim().length < 32) {
  console.error("FATAL: JWT_SECRET is set too short. Make sure it is at least 32 characters long.");
  process.exit(1);
}
