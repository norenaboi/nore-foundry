import { Router, Request, Response } from "express";
import { isLoggedIn } from "./jwt";
import { COOKIE_NAME } from "./auth";

import path from "path";
import fs from "fs/promises";

export const mainRouter = Router();

mainRouter.get("/me", (req: Request, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  return res.json({ username: req.user.username, role: req.user.role });
});

// GET /api/read-compose — read docker-compose.yml from local path
mainRouter.get("/api/read-compose", async (req: Request, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const appPath = req.query.path as string;
  if (!appPath) {
    return res.status(400).json({ error: "Path parameter is required" });
  }

  try {
    // Try both docker-compose.yml and compose.yml
    const possibleFiles = [
      path.join(appPath, "docker-compose.yml"),
      path.join(appPath, "compose.yml"),
      path.join(appPath, "docker-compose.yaml"),
      path.join(appPath, "compose.yaml"),
    ];

    for (const filePath of possibleFiles) {
      try {
        const content = await fs.readFile(filePath, "utf-8");
        return res.json({ content, path: filePath });
      } catch (err) {
        // File doesn't exist, try next one
        continue;
      }
    }

    // No compose file found
    return res.status(404).json({ error: "No docker-compose file found" });
  } catch (error) {
    console.error("Error reading docker-compose file:", error);
    return res.status(500).json({ error: "Failed to read docker-compose file" });
  }
});

// GET /login — serve the login page
mainRouter.get("/", async (req: Request, res: Response) => {
  if (await isLoggedIn(req, COOKIE_NAME)) {
    return res.sendFile(path.join(__dirname, "..", "public", "index.html"));
  }
  return res.redirect("/login");
});
