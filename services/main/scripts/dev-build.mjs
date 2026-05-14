#!/usr/bin/env node
/**
 * dev-build.mjs
 *
 * Hashes each service's source files (src/ + public/) and only runs
 * `npm run build` for services whose hash has changed since the last run.
 * The hash cache is stored in each service's dist/ directory so it is
 * automatically invalidated by a clean build.
 */

import { createHash } from "node:crypto";
import { execSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

const SERVICES_DIR = resolve(__dirname, "../../");

const SERVICES = [
  "main",
  "auto-deploy",
  "log-manager",
  "secret-manager",
  "uptime-monitor",
];

// ── Helpers ─────────────────────────────────────────────────────────────────

/** Recursively collect all file paths under a directory. */
function collectFiles(dir) {
  if (!existsSync(dir)) return [];
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full));
    } else {
      results.push(full);
    }
  }
  return results.sort(); // stable order matters for the hash
}

/** Hash the contents of all source files in a service. */
function hashService(serviceDir) {
  const hash = createHash("sha256");
  const dirs = [join(serviceDir, "src"), join(serviceDir, "public")];
  for (const dir of dirs) {
    for (const file of collectFiles(dir)) {
      // Skip compiled output that may have leaked into public/
      if (file.includes("/dist/")) continue;
      hash.update(file); // include path so renames are detected
      hash.update(readFileSync(file));
    }
  }
  return hash.digest("hex");
}

/** Path where we persist the hash for a service. */
function hashCachePath(serviceDir) {
  return join(serviceDir, "dist", ".src-hash");
}

/** Read the previously stored hash (empty string if none). */
function readCachedHash(serviceDir) {
  const p = hashCachePath(serviceDir);
  return existsSync(p) ? readFileSync(p, "utf8").trim() : "";
}

/** Persist the hash after a successful build. */
function writeCachedHash(serviceDir, hash) {
  const distDir = join(serviceDir, "dist");
  if (!existsSync(distDir)) return; // build may have failed
  writeFileSync(hashCachePath(serviceDir), hash, "utf8");
}

// ── Main ─────────────────────────────────────────────────────────────────────

const dirty = [];

for (const name of SERVICES) {
  const serviceDir = join(SERVICES_DIR, name);
  const current = hashService(serviceDir);
  const cached = readCachedHash(serviceDir);

  if (current === cached) {
    console.log(`[dev-build] ${name}: unchanged, skipping build`);
  } else {
    console.log(`[dev-build] ${name}: sources changed, queuing build`);
    dirty.push({ name, serviceDir, hash: current });
  }
}

if (dirty.length === 0) {
  console.log("[dev-build] Nothing to build.");
} else {
  const workspaceArgs = dirty
    .map(({ name }) => `--workspace=../${name}`)
    .join(" ");

  console.log(`[dev-build] Building: ${dirty.map((d) => d.name).join(", ")}`);
  try {
    execSync(`npm run build ${workspaceArgs}`, {
      stdio: "inherit",
      cwd: resolve(__dirname, "../"),
    });
    // Only update the cache after a successful build
    for (const { serviceDir, hash } of dirty) {
      writeCachedHash(serviceDir, hash);
    }
  } catch (err) {
    console.error("[dev-build] Build failed — cache not updated.");
    process.exit(1);
  }
}
