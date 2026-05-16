import { Router, Request, Response } from "express";
import { isLoggedIn } from "./jwt";
import { COOKIE_NAME } from "./auth";

import path from "path";

export const mainRouter = Router();

mainRouter.get("/me", (req: Request, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  return res.json({ username: req.user.username, role: req.user.role });
});

// GET /login — serve the login page
mainRouter.get("/", async (req: Request, res: Response) => {
  if (await isLoggedIn(req, COOKIE_NAME)) {
    return res.sendFile(path.join(__dirname, "..", "public", "index.html"));
  }
  return res.redirect("/login");
});
