import crypto from "node:crypto";
import type { RequestHandler } from "express";

// Hashing first gives equal-length buffers, so comparison time doesn't reveal the secret's length.
export function safeEqual(a: string, b: string): boolean {
  const hash = (value: string) => crypto.createHash("sha256").update(value).digest();
  return crypto.timingSafeEqual(hash(a), hash(b));
}

export function createBasicAuth(): RequestHandler | null {
  const username = process.env.APP_USERNAME || "admin";
  const password = process.env.APP_PASSWORD;

  if (!password) {
    if (process.env.NODE_ENV === "production" && process.env.AUTH_DISABLED !== "true") {
      throw new Error(
        "APP_PASSWORD is not set. Set it to protect the app, or set AUTH_DISABLED=true " +
        "if access is already restricted another way (for example a private Replit deployment)."
      );
    }
    console.warn("[auth] APP_PASSWORD not set: the app is running without authentication");
    return null;
  }

  return (req, res, next) => {
    const [scheme, encoded] = (req.headers.authorization ?? "").split(" ");
    if (scheme === "Basic" && encoded) {
      const decoded = Buffer.from(encoded, "base64").toString("utf8");
      const separator = decoded.indexOf(":");
      if (separator >= 0) {
        const usernameOk = safeEqual(decoded.slice(0, separator), username);
        const passwordOk = safeEqual(decoded.slice(separator + 1), password);
        if (usernameOk && passwordOk) return next();
      }
    }
    res.set("WWW-Authenticate", 'Basic realm="LinguaLens", charset="UTF-8"');
    res.status(401).send("Authentication required");
  };
}
