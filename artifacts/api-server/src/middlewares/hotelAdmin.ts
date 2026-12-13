import { getAuth } from "@clerk/express";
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
  return getAuth(req).userId ?? null;
}

export async function findHotelAdmin(
  userId: string,
): Promise<typeof hotelAdminsTable.$inferSelect | undefined> {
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
