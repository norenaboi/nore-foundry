import { Request, Response, NextFunction } from "express";
import { jwtVerify, SignJWT, JWTPayload, errors as JoseErrors } from "jose";
import { env } from "./env";


// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface AuthPayload extends JWTPayload {
  sub: string;
  username?: string;
  role?: string;
}

// Extend Express Request so downstream handlers can read req.user
declare global {
  namespace Express {
    interface Request {
      user?: AuthPayload;
    }
  }
}

// ---------------------------------------------------------------------------
// Cookie parser
// ---------------------------------------------------------------------------

export function parseCookies(req: Request): Record<string, string> {
  const cookies: Record<string, string> = {};
  const header = req.headers.cookie;
  if (!header) return cookies;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    cookies[part.slice(0, idx).trim()] = decodeURIComponent(
      part.slice(idx + 1).trim(),
    );
  }
  return cookies;
}

// ---------------------------------------------------------------------------
// JWT secret
// Encode once at module load — every call to jwtVerify reuses this reference.
// Services must set JWT_SECRET in their environment before importing this package.
// ---------------------------------------------------------------------------

export function getSecret(): Uint8Array {
  const raw = env.JWT_SECRET;
  if (!raw || raw.length < 32) {
    throw new Error(
      "FATAL: JWT_SECRET is not set or is shorter than 32 characters.",
    );
  }
  return new TextEncoder().encode(raw);
}

// ---------------------------------------------------------------------------
// JWT signing
// Signs a new HS256 token with the given payload.
// expiresIn accepts a zeit/ms-style string, e.g. "2h", "7d".
// ---------------------------------------------------------------------------

export async function signJWT(
  payload: Omit<AuthPayload, "iat" | "exp">,
  expiresIn: string = "8h",
): Promise<string> {
  const secret = getSecret();
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(secret);
}

// ---------------------------------------------------------------------------
// Token extraction
// Checks Authorization header first (Bearer <token>), then the accessToken cookie.
// ---------------------------------------------------------------------------

function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith("Bearer ")) {
    return authHeader.slice(7);
  }
  return parseCookies(req).accessToken ?? null;
}

// ---------------------------------------------------------------------------
// JWT middleware
// Verifies the access token on every protected request.
// Attaches the decoded payload to req.user so route handlers can read it.
// ---------------------------------------------------------------------------

export async function verifyJWT(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const token = extractToken(req);

  if (!token) {
    return res.redirect("/login");
  }

  try {
    const secret = getSecret();
    const { payload } = await jwtVerify<AuthPayload>(token, secret, {
      algorithms: ["HS256"],
    });
    req.user = payload;
    next();
  } catch (err) {
    // jose throws typed errors — map each to the right HTTP status
    if (err instanceof JoseErrors.JWTExpired) {
      console.error("[jwt] Token expired.");
      return res.redirect("/login");
    }
    if (
      err instanceof JoseErrors.JWTInvalid ||
      err instanceof JoseErrors.JWSSignatureVerificationFailed ||
      err instanceof JoseErrors.JWSInvalid
    ) {
      console.error("[jwt] Invalid token.");
      return res.redirect("/login");
    }
    // Unexpected error (e.g. JWT_SECRET not set) — don't leak details
    console.error("[jwt] verifyJWT unexpected error:", err);
    return res.redirect("/login");
  }
}

// ---------------------------------------------------------------------------
// Returns true when the request already carries a valid, non-expired JWT cookie.
// ---------------------------------------------------------------------------
export async function isLoggedIn(req: Request, cookie_name: string): Promise<boolean> {
  const token = parseCookies(req)[cookie_name];
  if (!token) return false;
  try {
    await jwtVerify(token, getSecret(), { algorithms: ["HS256"] });
    return true;
  } catch {
    return false;
  }
}


// ---------------------------------------------------------------------------
// Role guard — use after verifyJWT
// Example: router.get("/admin", verifyJWT, requireRole("admin"), handler)
// ---------------------------------------------------------------------------

export function requireRole(role: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: "Unauthorized." });
    }
    if (req.user.role !== role) {
      return res.status(403).json({ error: "Forbidden." });
    }
    next();
  };
}

// ---------------------------------------------------------------------------
// Rate limiter
// Sliding window per IP. Defaults match the original admin limiter values.
// Pass custom values when mounting on a specific route.
//
// Example:
//   app.use("/login", rateLimiter({ maxAttempts: 5, windowSeconds: 60 }))
// ---------------------------------------------------------------------------

const attemptStore = new Map<string, number[]>();

// ---------------------------------------------------------------------------
// Resolves the role from an already-verified req.user, or by doing a one-off
// JWT verification when rateLimiter sits before verifyJWT in the chain.
// Returns null when no valid token is present or verification fails.
// ---------------------------------------------------------------------------
async function resolveRole(req: Request): Promise<string | null> {
  // Fast path: verifyJWT already ran and populated req.user.
  if (req.user?.role) return req.user.role;

  // Slow path: inspect the raw token ourselves.
  const token = extractToken(req);
  if (!token) return null;
  try {
    const { payload } = await jwtVerify<AuthPayload>(token, getSecret(), {
      algorithms: ["HS256"],
    });
    return payload.role ?? null;
  } catch {
    return null;
  }
}

export function rateLimiter(options?: {
  maxAttempts?: number;
  windowSeconds?: number;
}) {
  const maxAttempts = options?.maxAttempts ?? 30;
  const windowSeconds = options?.windowSeconds ?? 60;

  return async (req: Request, res: Response, next: NextFunction) => {
    // Admins are exempt from rate limiting.
    const role = await resolveRole(req);
    if (role === "admin") return next();

    const ip = req.ip || req.socket?.remoteAddress || "unknown";
    const now = Date.now() / 1000;

    const recent = (attemptStore.get(ip) ?? []).filter(
      (t) => now - t < windowSeconds,
    );

    if (recent.length >= maxAttempts) {
      return res
        .status(429)
        .json({ error: "Too many requests. Please slow down." });
    }

    recent.push(now);
    attemptStore.set(ip, recent);
    next();
  };
}
