import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { prisma } from "../db";
import { ApiError, asyncHandler } from "../utils/http";
import { effectivePlan } from "../services/usage";

export const prices = { CREATOR: 20, BUSINESS: 49, AGENCY: 72 };
const paidPlan = z.enum(["CREATOR", "BUSINESS", "AGENCY"]);

export function billing() {
  const key = process.env.PAYSTACK_SECRET_KEY;
  const rate = Number(process.env.KES_PER_USD);
  const origin = process.env.FRONTEND_URL;
  if (!key?.startsWith(process.env.VERCEL_ENV === "production" ? "sk_live_" : "sk_test_")
    || !origin?.startsWith("https://") || !(rate > 0 && rate < 10000)) return null;
  return { key, rate, origin };
}

async function gateway(key: string, path: string, body?: object) {
  try {
    const response = await fetch("https://api.paystack.co/transaction/" + path, {
      method: body ? "POST" : "GET",
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: body && JSON.stringify(body), signal: AbortSignal.timeout(10000),
    });
    const result = await response.json();
    if (response.ok && result.status === true && result.data) return result.data;
  } catch {}
  throw new ApiError(502, "Paystack is unavailable. Please check your payment status before retrying.");
}

export const checkout = asyncHandler(async (req, res) => {
  const config = billing();
  if (!config) throw new ApiError(503, "Checkout is unavailable.");
  const { plan, amount } = z.object({ plan: paidPlan, amount: z.number().int().positive() }).parse(req.body);
  if (amount !== Math.round(prices[plan] * config.rate * 100)) throw new ApiError(409, "Price changed. Reload plans.");
  const userId = req.user!.id;
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, subscription: true } });
  if (effectivePlan(user.subscription) !== "FREE") throw new ApiError(409, "Wait until your current plan ends.");
  const reference = "pp-" + randomUUID();
  await prisma.payment.create({ data: { reference, userId, amount, plan } });
  const data = await gateway(config.key, "initialize", {
    reference, amount, currency: "KES", channels: ["mobile_money", "card"], email: user.email,
    callback_url: new URL("/app/subscription", config.origin).href,
  });
  if (data.reference !== reference || !/^https:\/\/checkout\.paystack\.com\/[a-zA-Z0-9_-]+$/.test(data.authorization_url))
    throw new ApiError(502, "Invalid checkout response.");
  res.json({ url: data.authorization_url });
});

export function monthAfter(start: Date) {
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 1);
  if (end.getUTCDate() !== start.getUTCDate()) end.setUTCDate(0);
  return end;
}

export async function verify(key: string, reference: string, userId?: string) {
  const payment = await prisma.payment.findUnique({ where: { reference } });
  if (!payment || (userId && payment.userId !== userId)) return false;
  if (payment.appliedAt) return true;
  const data = await gateway(key, "verify/" + encodeURIComponent(reference));
  if (data.status !== "success" || data.reference !== reference || data.amount !== payment.amount ||
      data.currency !== "KES" || data.domain !== (key.startsWith("sk_live_") ? "live" : "test")) return false;
  await prisma.$transaction(async tx => {
    const now = new Date();
    const claimed = await tx.payment.updateMany({ where: { reference, appliedAt: null }, data: { appliedAt: now } });
    if (!claimed.count) return;
    const where = { userId: payment.userId };
    const current = await tx.subscription.findUnique({ where });
    if (effectivePlan(current) !== "FREE" && current?.plan !== payment.plan)
      throw new ApiError(409, "A different subscription is active. Contact support for payment review.");
    const start = current?.renewsAt && current.renewsAt > now ? current.renewsAt : now;
    const update = { plan: payment.plan, startedAt: now, renewsAt: monthAfter(start) };
    await tx.subscription.upsert({ where, create: { ...where, ...update }, update });
  }, { isolationLevel: "Serializable" });
  return true;
}

export const confirm = asyncHandler(async (req, res) => {
  const config = billing();
  if (!config) throw new ApiError(503, "Checkout is unavailable.");
  const reference = z.string().regex(/^pp-[a-f0-9-]{36}$/).parse(req.body.reference);
  res.json({ verified: await verify(config.key, reference, req.user!.id) });
});

export const webhook = asyncHandler(async (req, res) => {
  const config = billing();
  const signature = req.get("x-paystack-signature") || "";
  if (!config || !Buffer.isBuffer(req.body) || !/^[a-f0-9]{128}$/.test(signature) ||
    !timingSafeEqual(Buffer.from(signature, "hex"), createHmac("sha512", config.key).update(req.body).digest()))
    throw new ApiError(401, "Invalid signature.");
  const event = JSON.parse(req.body.toString());
  if (event.event === "charge.success" && /^pp-[a-f0-9-]{36}$/.test(event.data?.reference)) {
    if (!await verify(config.key, event.data.reference)) throw new ApiError(503, "Unverified payment.");
  }
  res.sendStatus(200);
});
