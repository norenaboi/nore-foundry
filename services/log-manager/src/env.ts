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
