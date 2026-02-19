import { createHash, randomBytes, timingSafeEqual } from "crypto";
import type { Request, Response, NextFunction } from "express";
import { storage } from "./storage";
import { emailService } from "./email-service";

const RECOVERY_EMAIL = "eliav.amsellem@gmail.com";
const SESSION_COOKIE = "ll_session";
const RESET_TOKEN_EXPIRY_MS = 60 * 60 * 1000;

const activeSessions = new Map<string, { createdAt: number }>();

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = createHash("sha256").update(salt + password).digest("hex");
  return salt + ":" + hash;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const computed = createHash("sha256").update(salt + password).digest("hex");
  try {
    return timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(computed, "hex"));
  } catch {
    return false;
  }
}

function generateToken(): string {
  return randomBytes(32).toString("hex");
}

export function authMiddleware(req: Request, res: Response, next: NextFunction) {
  if (req.path.startsWith("/api/auth/")) {
    return next();
  }

  const sessionToken = req.cookies?.[SESSION_COOKIE];
  if (!sessionToken || !activeSessions.has(sessionToken)) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  next();
}

export async function registerAuthRoutes(app: any) {
  app.get("/api/auth/status", async (_req: Request, res: Response) => {
    try {
      const auth = await storage.getAppAuth();
      const sessionToken = _req.cookies?.[SESSION_COOKIE];
      const isLoggedIn = !!(sessionToken && activeSessions.has(sessionToken));

      res.json({
        isSetup: !!auth,
        isLoggedIn,
      });
    } catch (error) {
      console.error("Error checking auth status:", error);
      res.status(500).json({ error: "Failed to check auth status" });
    }
  });

  app.post("/api/auth/setup", async (req: Request, res: Response) => {
    try {
      const existing = await storage.getAppAuth();
      if (existing) {
        return res.status(400).json({ error: "Password already configured" });
      }

      const { password } = req.body;
      if (!password || password.length < 6) {
        return res.status(400).json({ error: "Password must be at least 6 characters" });
      }

      const passwordHash = hashPassword(password);
      await storage.createAppAuth(passwordHash);

      const sessionToken = generateToken();
      activeSessions.set(sessionToken, { createdAt: Date.now() });
      res.cookie(SESSION_COOKIE, sessionToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 30 * 24 * 60 * 60 * 1000,
      });

      res.json({ success: true });
    } catch (error) {
      console.error("Error setting up auth:", error);
      res.status(500).json({ error: "Failed to set up password" });
    }
  });

  app.post("/api/auth/login", async (req: Request, res: Response) => {
    try {
      const auth = await storage.getAppAuth();
      if (!auth) {
        return res.status(400).json({ error: "Password not configured yet" });
      }

      const { password } = req.body;
      if (!password || !verifyPassword(password, auth.passwordHash)) {
        return res.status(401).json({ error: "Incorrect password" });
      }

      const sessionToken = generateToken();
      activeSessions.set(sessionToken, { createdAt: Date.now() });
      res.cookie(SESSION_COOKIE, sessionToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 30 * 24 * 60 * 60 * 1000,
      });

      res.json({ success: true });
    } catch (error) {
      console.error("Error logging in:", error);
      res.status(500).json({ error: "Failed to log in" });
    }
  });

  app.post("/api/auth/logout", async (req: Request, res: Response) => {
    const sessionToken = req.cookies?.[SESSION_COOKIE];
    if (sessionToken) {
      activeSessions.delete(sessionToken);
    }
    res.clearCookie(SESSION_COOKIE);
    res.json({ success: true });
  });

  app.post("/api/auth/forgot-password", async (_req: Request, res: Response) => {
    try {
      const auth = await storage.getAppAuth();
      if (!auth) {
        return res.status(400).json({ error: "Password not configured yet" });
      }

      const resetToken = generateToken();
      const expiry = new Date(Date.now() + RESET_TOKEN_EXPIRY_MS);
      await storage.setResetToken(auth.id, resetToken, expiry);

      const appUrl = _req.headers.origin || `${_req.protocol}://${_req.get("host")}`;
      const resetLink = `${appUrl}/reset-password?token=${resetToken}`;

      await emailService.sendEmail({
        to: [{ email: RECOVERY_EMAIL }],
        from: { email: RECOVERY_EMAIL, name: "LinguaLens" },
        subject: "LinguaLens - Password Reset",
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 500px; margin: 0 auto; padding: 20px;">
            <h2 style="color: #333;">Password Reset Request</h2>
            <p>You requested a password reset for your LinguaLens app.</p>
            <p>Click the link below to set a new password. This link expires in 1 hour.</p>
            <a href="${resetLink}" style="display: inline-block; padding: 12px 24px; background-color: #2563eb; color: white; text-decoration: none; border-radius: 6px; margin: 16px 0;">Reset Password</a>
            <p style="font-size: 12px; color: #888;">If you didn't request this, you can ignore this email.</p>
          </div>
        `,
        text: `Password reset link: ${resetLink}\nThis link expires in 1 hour.`,
      });

      res.json({ success: true, message: "Reset email sent" });
    } catch (error) {
      console.error("Error sending reset email:", error);
      res.status(500).json({ error: "Failed to send reset email" });
    }
  });

  app.post("/api/auth/reset-password", async (req: Request, res: Response) => {
    try {
      const { token, password } = req.body;
      if (!token || !password || password.length < 6) {
        return res.status(400).json({ error: "Valid token and password (min 6 chars) required" });
      }

      const auth = await storage.getAppAuth();
      if (!auth || !auth.resetToken || !auth.resetTokenExpiry) {
        return res.status(400).json({ error: "No reset request found" });
      }

      if (auth.resetToken !== token || new Date() > auth.resetTokenExpiry) {
        return res.status(400).json({ error: "Invalid or expired reset token" });
      }

      const passwordHash = hashPassword(password);
      await storage.updateAppAuthPassword(auth.id, passwordHash);

      activeSessions.clear();

      const sessionToken = generateToken();
      activeSessions.set(sessionToken, { createdAt: Date.now() });
      res.cookie(SESSION_COOKIE, sessionToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 30 * 24 * 60 * 60 * 1000,
      });

      res.json({ success: true });
    } catch (error) {
      console.error("Error resetting password:", error);
      res.status(500).json({ error: "Failed to reset password" });
    }
  });
}
