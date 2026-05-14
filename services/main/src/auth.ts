import { Request, Response, Router } from "express";
import path from "path";
import bcrypt from "bcrypt";
import { env } from "./env";
import { signJWT, isLoggedIn } from "./jwt";
import { getUserByUsername, recordLogin } from "./user_db";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const COOKIE_NAME = "accessToken";
const JWT_TTL = "8h";

/**
 * Verify username + password against the DB.
 * Returns the user record on success, null on failure.
 */
async function verifyCredentials(username: string, password: string) {
  const user = await getUserByUsername(username);
  if (!user) {
    // Run a dummy compare so the timing is indistinguishable from a real miss.
    await bcrypt.compare(password, "$2b$12$invalidhashpadding000000000000000000000000000000000000000");
    return null;
  }
  const match = await bcrypt.compare(password, user.password);
  return match ? user : null;
}

/**
 * Mint a signed JWT and attach it as an HttpOnly, SameSite=Strict cookie.
 */
async function issueTokenCookie(res: Response, userId: string, username: string, role: string) {
  const token = await signJWT({ sub: userId, username, role }, JWT_TTL);

  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge: 8 * 60 * 60 * 1000, // 8 h in ms
  });
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

export const loginRouter = Router();

// GET /login — serve the login page
loginRouter.get("/", async (req: Request, res: Response) => {
  if (await isLoggedIn(req, COOKIE_NAME)) {
    return res.sendFile(path.join(__dirname, "..", "public", "index.html"));
  }
  return res.sendFile(path.join(__dirname, "..", "public", "login.html"));
});

// POST /login — verify credentials, issue JWT cookie, record login
loginRouter.post("/login", async (req: Request, res: Response) => {
  const { username, password } = req.body ?? {};

  if (typeof username !== "string" || typeof password !== "string") {
    return res.status(400).json({ error: "Username and password are required." });
  }

  const user = await verifyCredentials(username.trim(), password);
  if (!user) {
    return res.status(401).json({ error: "Invalid username or password." });
  }

  await issueTokenCookie(res, user.id, user.username, user.role);
  await recordLogin(Number(user.id), user.username);

  return res.json({ ok: true });
});

// POST /logout — clear the JWT cookie
loginRouter.post("/logout", (_req: Request, res: Response) => {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "strict",
  });
  return res.json({ ok: true });
});
