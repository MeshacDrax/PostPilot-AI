import { prisma } from "../db";
import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { ApiError } from "../utils/http";

const COOKIE_NAME = "postpilot_session";

export function setSessionCookie(res: Response, userId: string, version = 0) {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET must contain at least 32 characters");
  }
  const token = jwt.sign({ sub: userId, version }, secret, { expiresIn: "7d" });
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.COOKIE_SECURE === "true",
    sameSite: "strict",
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: "/",
  });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    secure: process.env.COOKIE_SECURE === "true",
    sameSite: "strict",
    path: "/",
  });
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const secret = process.env.JWT_SECRET;
  const token = req.cookies?.[COOKIE_NAME] as string | undefined;
  if (!secret || !token) {
    next(new ApiError(401, "Authentication required"));
    return;
  }
  try {
    const payload = jwt.verify(token, secret);
    if (typeof payload === "string" || typeof payload.sub !== "string") {
      throw new Error("Invalid session");
    }
    if (!Number.isInteger(payload.version)) throw new Error("Invalid session");
    const current = await prisma.user.findFirst({
      where: { id: payload.sub, sessionVersion: payload.version }, select: { id: true },
    }).catch((error) => { next(error); return undefined; });
    if (current === undefined) return;
    if (!current) throw new Error("Expired session");
    req.user = { id: payload.sub, email: "", name: "" };
    next();
  } catch {
    next(new ApiError(401, "Session expired or invalid"));
  }
}
