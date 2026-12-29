import { prisma } from "../db";
import { Request, Response } from "express";

export function healthController(_req: Request, res: Response) {
  res.json({ success: true, status: "ok" });
}

// Liveness is independent of whether account storage is ready.
export async function readinessController(_req: Request, res: Response) {
  res.set("Cache-Control", "no-store");
  try {
    await prisma.user.findFirst({ select: { sessionVersion: true } });
    res.json({ success: true, status: "ready" });
  } catch {
    res.status(503).json({ success: false, status: "unavailable" });
  }
}
