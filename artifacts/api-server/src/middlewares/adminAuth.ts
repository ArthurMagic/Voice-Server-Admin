import { type Request, type Response, type NextFunction } from "express";
import { logger } from "../lib/logger";

/**
 * Admin API key middleware.
 *
 * When ADMIN_API_KEY is set in the environment, all /api requests
 * must include the header:  Authorization: Bearer <key>
 *
 * If ADMIN_API_KEY is not set, the middleware allows all requests
 * through (useful for local dev or when deploying behind YunoHost SSO).
 *
 * Usage: deploy behind YunoHost reverse-proxy SSO, or set ADMIN_API_KEY
 * to a long random secret and pass it from your trusted front-end.
 */
export function adminAuth(req: Request, res: Response, next: NextFunction): void {
  const apiKey = process.env.ADMIN_API_KEY;

  if (!apiKey) {
    // No key configured — skip auth (must be protected by external proxy)
    next();
    return;
  }

  const header = req.headers["authorization"] ?? "";
  const provided = header.startsWith("Bearer ") ? header.slice(7) : "";

  if (!provided || provided !== apiKey) {
    logger.warn({ ip: req.ip, path: req.path }, "Unauthorized API access attempt");
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  next();
}
