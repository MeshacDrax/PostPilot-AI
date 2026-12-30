import jwt from "jsonwebtoken";
import { createPublicKey } from "node:crypto";
import { prisma } from "../db";
import { asyncHandler } from "../utils/http";
import { checkDelivery } from "./publishing";

const issuer = "https://token.actions.githubusercontent.com";
const repo = "MeshacDrax/PostPilot-AI";
let cache: { until: number; keys: any[] } | undefined;
async function authorized(token: string) {
  const header = jwt.decode(token, { complete: true })?.header;
  if (!header?.kid || header.alg !== "RS256") return false;
  if (!cache || cache.until < Date.now()) {
    const res = await fetch(issuer + "/.well-known/jwks", {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return false;
    cache = { until: Date.now() + 300000, keys: (await res.json()).keys };
  }
  const jwk = cache.keys.find((k) => k.kid === header.kid && k.kty === "RSA");
  if (!jwk) return false;
  const claims = jwt.verify(
    token,
    createPublicKey({ key: jwk, format: "jwk" }),
    {
      issuer,
      audience: "postpilot-delivery",
      algorithms: ["RS256"],
      maxAge: "5m",
    },
  );
  return (
    typeof claims !== "string" &&
    claims.repository === repo &&
    claims.ref === "refs/heads/main" &&
    claims.workflow_ref ===
      repo + "/.github/workflows/delivery.yml@refs/heads/main" &&
    ["push", "schedule", "workflow_dispatch"].includes(claims.event_name)
  );
}
export const syncDelivery = asyncHandler(async (req, res) => {
  const token = req.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token || !(await authorized(token).catch(() => false)))
    return res.sendStatus(401);
  const due = await prisma.calendarPost.findMany({
    where: {
      status: "SCHEDULED",
      delivery: { in: ["scheduled", "sending"] },
      bufferId: { not: null },
      scheduledAt: { lte: new Date() },
      user: { bufferConnection: { isNot: null } },
    },
    select: { id: true },
    orderBy: { updatedAt: "asc" },
    take: 12,
  });
  let failures = 0;
  for (let i = 0; i < due.length; i += 6) {
    const results = await Promise.allSettled(
      due.slice(i, i + 6).map(checkDelivery),
    );
    failures += results.filter((r) => r.status === "rejected").length;
  }
  res.status(failures ? 502 : 200).json({ checked: due.length, failures });
});
