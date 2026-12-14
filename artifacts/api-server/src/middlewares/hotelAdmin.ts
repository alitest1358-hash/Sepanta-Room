/**
 * @clerk/express is loaded lazily: in LOCAL_ADMIN_DEMO mode Clerk is never
 * mounted on the app, so importing it eagerly is harmless but calling into it
 * is not.
 */
async function clerkUserId(req: Request): Promise<string | null> {
  const { getAuth } = await import("@clerk/express");
  return clerkUserId(req);
}
import type { NextFunction, Request, Response } from "express";
import { eq } from "drizzle-orm";
import { db, hotelAdminsTable } from "@workspace/db";

declare global {
  namespace Express {
    interface Request {
      hotelAdmin?: typeof hotelAdminsTable.$inferSelect;
    }
  }
}

export async function getSignedInUserId(req: Request): Promise<string | null> {
  const local = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "") && ["localhost", "127.0.0.1"].includes(req.hostname);
  if (process.env.LOCAL_ADMIN_DEMO === "1" && process.env.NODE_ENV !== "production" && local) return "local-demo";
  return clerkUserId(req);
}

export async function findHotelAdmin(
  userId: string,
): Promise<typeof hotelAdminsTable.$inferSelect | undefined> {
  if (userId === "local-demo") return { id: "00000000-0000-0000-0000-000000000000", clerkUserId: userId, email: "demo@localhost", role: "owner", createdAt: new Date() };
  const [admin] = await db
    .select()
    .from(hotelAdminsTable)
    .where(eq(hotelAdminsTable.clerkUserId, userId))
    .limit(1);
  return admin;
}

export async function requireHotelAdmin(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = await getSignedInUserId(req);
    if (!userId) {
      res.status(401).json({ error: "Sign in to continue" });
      return;
    }

    const admin = await findHotelAdmin(userId);
    if (!admin) {
      res.status(403).json({ error: "Hotel administrator access required" });
      return;
    }

    req.hotelAdmin = admin;
    next();
  } catch (error) {
    next(error);
  }
}
