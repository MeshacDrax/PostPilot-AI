import { describe, expect, it, vi, afterEach } from "vitest";
import { billing, monthAfter, prices, verify } from "./payments";
import { effectivePlan } from "../services/usage";

const db = vi.hoisted(() => ({
  payment: { findUnique: vi.fn(), updateMany: vi.fn() },
  subscription: { findUnique: vi.fn(), upsert: vi.fn() },
  $transaction: vi.fn(),
}));
vi.mock("../db", () => ({ prisma: db }));
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetAllMocks(); });

describe("one month checkout", () => {
  it("keeps test keys out of production", () => {
    vi.stubEnv("VERCEL_ENV", "production").stubEnv("PAYSTACK_SECRET_KEY", "sk_test_dummy")
      .stubEnv("KES_PER_USD", "130").stubEnv("FRONTEND_URL", "https://example.org");
    expect(billing()).toBeNull();
    expect(prices).toEqual({ CREATOR: 20, BUSINESS: 49, AGENCY: 72 });
  });
  it("clamps month end and expires entitlements", () => {
    expect(monthAfter(new Date("2028-01-31Z")).toISOString().slice(0,10)).toBe("2028-02-29");
    expect(effectivePlan({ plan: "AGENCY", renewsAt: new Date(0) })).toBe("FREE");
  });
  const payment = { reference: "ref", amount: 260000, plan: "CREATOR", userId: "owner" };
  const data = { status: "success", reference: "ref", amount: payment.amount, currency: "KES", domain: "test" };
  it.each([{ amount: 1 }, { currency: "USD" }, { domain: "live" }, { reference: "other" }, { status: "pending" }])("rejects %j", async mismatch => {
    db.payment.findUnique.mockResolvedValue(payment);
    vi.stubGlobal("fetch", async () => Response.json({status:true, data:{...data,...mismatch}}));
    expect(await verify("sk_test_dummy","ref")).toBe(false);
    expect(db.$transaction).not.toHaveBeenCalled();
  });
  it("checks ownership and grants access once on concurrent callbacks", async () => {
    db.payment.findUnique.mockResolvedValue(payment);
    db.payment.updateMany.mockResolvedValueOnce({count:1}).mockResolvedValueOnce({count:0});
    db.$transaction.mockImplementation(fn => fn(db));
    vi.stubGlobal("fetch", async () => Response.json({status:true,data}));
    expect(await verify("sk_test_dummy","ref","other")).toBe(false);
    await Promise.all([verify("sk_test_dummy","ref","owner"),verify("sk_test_dummy","ref")]);
    expect(db.subscription.upsert).toHaveBeenCalledTimes(1);
  });
});
