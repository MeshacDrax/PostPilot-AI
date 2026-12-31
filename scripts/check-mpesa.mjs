// Run explicitly with a test key only. Never import the app or open a database.
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

const key = process.env.PAYSTACK_SECRET_KEY;
if (!/^sk_test_[A-Za-z0-9]+$/.test(key ?? "") || process.env.VERCEL_ENV === "production") {
  throw new Error("Sandbox requires a Paystack test secret outside production.");
}
const rate = Number(process.env.KES_PER_USD);
if (!(rate > 0 && rate < 10000)) throw new Error("Set KES_PER_USD first.");
const amount = Math.round(20 * rate * 100);
const email = "postpilot-test@example.com";
async function paystack(path, body) {
  const response = await fetch("https://api.paystack.co/" + path, {
    method: body ? "POST" : "GET", redirect: "error",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: body && JSON.stringify(body), signal: AbortSignal.timeout(12000)
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.status || !result.data) throw new Error("Sandbox request failed, HTTP " + response.status);
  return result.data;
}
const checkout = "pp-test-" + randomUUID();
const init = await paystack("transaction/initialize", {
  email, amount, currency: "KES", reference: checkout, channels: ["mobile_money", "card"]
});
if (init.reference !== checkout || new URL(init.authorization_url).origin !== "https://checkout.paystack.com")
  throw new Error("Unexpected hosted checkout response.");
console.log("Sandbox hosted checkout initialized.");
const reference = "pp-test-" + randomUUID();
// https://paystack.com/docs/payments/test-payments/
const charge = await paystack("charge", {
  email, amount, currency: "KES", reference,
  mobile_money: { phone: "+254710000000", provider: "mpesa" }
});
if (charge.reference !== reference) throw new Error("Unexpected test charge reference.");
for (let i = 0; i < 12; i++) {
  await delay(4000);
  const data = await paystack("transaction/verify/" + reference);
  if (data.status === "failed") throw new Error("M-PESA sandbox declined.");
  if (data.status !== "success") continue;
  if (data.reference !== reference || data.amount !== amount || data.currency !== "KES" ||
      data.domain !== "test" || data.channel !== "mobile_money") throw new Error("Sandbox transaction mismatch.");
  console.log("Sandbox KES mobile money charge verified.");
  process.exit(0);
}
throw new Error("Sandbox confirmation still pending.");
