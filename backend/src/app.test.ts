import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import request from "supertest";
import { encryptAiApiKey } from "./services/aiCredentials";

const { prisma } = vi.hoisted(() => ({
  prisma: {
    user: { findUniqueOrThrow: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn() },
    calendarPost: { findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn() },
    brand: { findMany: vi.fn() },
    content: { findMany: vi.fn(), count: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
    subscription: { findUnique: vi.fn() },
    favorite: { upsert: vi.fn(), deleteMany: vi.fn() },
    aIConnection: { findUnique: vi.fn(), upsert: vi.fn(), deleteMany: vi.fn() },
    bufferConnection: { findUnique: vi.fn(), upsert: vi.fn(), deleteMany: vi.fn() },
    researchConnection: { findUnique: vi.fn(), upsert: vi.fn(), deleteMany: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock("./db", () => ({ prisma }));

import app from "./app";

const secret = "test-secret-for-postpilot-authentication-0123456789";
const sessionCookie = () => `postpilot_session=${jwt.sign({ sub: "user-1", version: 0 }, secret)}`;

beforeEach(() => {
  process.env.JWT_SECRET = secret;
  process.env.FRONTEND_URL = "http://localhost:5173";
  delete process.env.AI_API_KEY;
  delete process.env.AI_CREDENTIALS_SECRET;
  vi.resetAllMocks();
  prisma.user.findFirst.mockResolvedValue({ id: "user-1" });
  prisma.aIConnection.findUnique.mockResolvedValue(null);
  prisma.aIConnection.deleteMany.mockResolvedValue({ count: 0 });
  prisma.researchConnection.findUnique.mockResolvedValue(null);
  prisma.researchConnection.deleteMany.mockResolvedValue({ count: 0 });
});

afterEach(() => {
  delete process.env.AI_API_KEY;
  delete process.env.AI_CREDENTIALS_SECRET;
});

describe("authentication API", () => {
  it("registers a user with a hashed password and creates a session cookie", async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockResolvedValue({ id: "user-1", name: "Alex Smith", email: "alex@example.com" });
    const response = await request(app).post("/api/auth/register").send({
      name: "Alex Smith",
      email: "Alex@example.com",
      password: "safe-password-123",
    });

    expect(response.status).toBe(201);
    expect(response.body.user.email).toBe("alex@example.com");
    expect(response.headers["set-cookie"][0]).toContain("postpilot_session=");
    expect(response.body.recoveryCode).toMatch(/^[a-f0-9]{40}$/);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(prisma.user.create.mock.calls[0][0].data.passwordResetTokens.create.tokenHash).not.toEqual(response.body.recoveryCode);
    const submittedHash = prisma.user.create.mock.calls[0][0].data.passwordHash;
    expect(submittedHash).not.toBe("safe-password-123");
    expect(await bcrypt.compare("safe-password-123", submittedHash)).toBe(true);
  });

  it("rejects sessions revoked by a password reset", async () => {
    prisma.user.findFirst.mockResolvedValue(null);
    await request(app).get("/api/auth/me").set("Cookie", sessionCookie()).expect(401);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it("authenticates a user with a valid password", async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: "user-1",
      name: "Alex Smith",
      email: "alex@example.com",
      passwordHash: await bcrypt.hash("safe-password-123", 4),
    });
    const response = await request(app).post("/api/auth/login").send({
      email: "alex@example.com",
      password: "safe-password-123",
    });

    expect(response.status).toBe(200);
    expect(response.headers["set-cookie"][0]).toContain("postpilot_session=");
  });

  it("rejects unauthenticated workspace requests", async () => {
    const response = await request(app).get("/api/brands");
    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({ success: false, message: "Authentication required" });
    expect(prisma.brand.findMany).not.toHaveBeenCalled();
  });

  it("lists brand profiles only after authenticating the user", async () => {
    prisma.brand.findMany.mockResolvedValue([{ id: "brand-1", userId: "user-1", name: "Studio North" }]);
    const response = await request(app).get("/api/brands").set("Cookie", sessionCookie());

    expect(response.status).toBe(200);
    expect(response.body.brands).toHaveLength(1);
    expect(prisma.brand.findMany.mock.calls[0][0].where.userId).toBe("user-1");
  });

  it("reports AI configuration without exposing provider credentials", async () => {
    const response = await request(app).get("/api/ai/status").set("Cookie", sessionCookie());

    expect(response.status).toBe(200);
    expect(response.body.ai).toMatchObject({
      configured: false,
      provider: "api.openai.com",
      model: "gpt-4o-mini",
    });
    expect(JSON.stringify(response.body)).not.toContain("apiKey");
  });

  it("reports an account connection without exposing its encrypted or decrypted key", async () => {
    process.env.AI_CREDENTIALS_SECRET = "d".repeat(64);
    prisma.aIConnection.findUnique
      .mockResolvedValueOnce({
        provider: "OPENAI_COMPATIBLE",
        baseUrl: "https://provider.example/v1",
        model: "custom-model",
        encryptedApiKey: encryptAiApiKey("account-test-key"),
      })
      .mockResolvedValueOnce({
        provider: "OPENAI_COMPATIBLE",
        baseUrl: "https://provider.example/v1",
        model: "custom-model",
      });
    const response = await request(app).get("/api/ai/status").set("Cookie", sessionCookie());

    expect(response.status).toBe(200);
    expect(response.body.ai).toMatchObject({
      configured: true,
      provider: "provider.example",
      model: "custom-model",
      source: "account",
      hasAccountConnection: true,
    });
    expect(JSON.stringify(response.body)).not.toContain("account-test-key");
  });

  it("explains that provider checks require a server-side key", async () => {
    const response = await request(app).post("/api/ai/test").set("Cookie", sessionCookie());

    expect(response.status).toBe(503);
    expect(response.body.success).toBe(false);
    expect(response.body.message).toContain("No AI provider key is configured");
  });

  it("requires an encryption secret before accepting account API keys", async () => {
    delete process.env.AI_CREDENTIALS_SECRET;
    const response = await request(app)
      .put("/api/ai/connection")
      .set("Cookie", sessionCookie())
      .send({ provider: "OPENAI", apiKey: "server-test-key", model: "gpt-4o-mini" });

    expect(response.status).toBe(503);
    expect(response.body.message).toContain("AI_CREDENTIALS_SECRET");
    expect(prisma.aIConnection.upsert).not.toHaveBeenCalled();
  });

  it("stores account provider keys encrypted and never returns them", async () => {
    process.env.AI_CREDENTIALS_SECRET = "a".repeat(64);
    prisma.aIConnection.findUnique.mockResolvedValue(null);
    prisma.aIConnection.upsert.mockResolvedValue({
      provider: "OPENAI",
      baseUrl: null,
      model: "gpt-4o-mini",
      updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    });
    const response = await request(app)
      .put("/api/ai/connection")
      .set("Cookie", sessionCookie())
      .send({ provider: "OPENAI", apiKey: "private-test-key", model: "gpt-4o-mini" });

    expect(response.status).toBe(200);
    expect(response.body.connection).toMatchObject({
      provider: "OPENAI",
      model: "gpt-4o-mini",
      hasApiKey: true,
    });
    expect(JSON.stringify(response.body)).not.toContain("private-test-key");
    const storedKey = prisma.aIConnection.upsert.mock.calls[0][0].create.encryptedApiKey;
    expect(storedKey).not.toContain("private-test-key");
    expect(storedKey).toMatch(/^v1:/);
  });

  it("retains an existing encrypted key when updating provider settings without a new key", async () => {
    process.env.AI_CREDENTIALS_SECRET = "b".repeat(64);
    prisma.aIConnection.findUnique.mockResolvedValue({
      encryptedApiKey: encryptAiApiKey("existing-test-key"),
    });
    prisma.aIConnection.upsert.mockResolvedValue({
      provider: "OPENAI_COMPATIBLE",
      baseUrl: "https://provider.example/v1",
      model: "custom-model",
      updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    });
    const response = await request(app)
      .put("/api/ai/connection")
      .set("Cookie", sessionCookie())
      .send({
        provider: "OPENAI_COMPATIBLE",
        baseUrl: "https://provider.example/v1",
        model: "custom-model",
      });

    expect(response.status).toBe(200);
    expect(prisma.aIConnection.upsert.mock.calls[0][0].update).not.toHaveProperty("encryptedApiKey");
    expect(JSON.stringify(response.body)).not.toContain("existing-test-key");
  });

  it("rejects compatible provider URLs with embedded credentials", async () => {
    process.env.AI_CREDENTIALS_SECRET = "c".repeat(64);
    const response = await request(app)
      .put("/api/ai/connection")
      .set("Cookie", sessionCookie())
      .send({
        provider: "OPENAI_COMPATIBLE",
        apiKey: "private-test-key",
        model: "custom-model",
        baseUrl: "https://user:password@provider.example/v1",
      });

    expect(response.status).toBe(400);
    expect(response.body.message).toContain("without embedded credentials");
    expect(prisma.aIConnection.upsert).not.toHaveBeenCalled();
  });

  it("stores Tavily keys encrypted and returns only connection status", async () => {
    process.env.AI_CREDENTIALS_SECRET = "e".repeat(64);
    prisma.researchConnection.findUnique.mockResolvedValue(null);
    prisma.researchConnection.upsert.mockResolvedValue({});
    const response = await request(app)
      .put("/api/ai/research-connection")
      .set("Cookie", sessionCookie())
      .send({ apiKey: "private-tavily-test-key" });

    expect(response.status).toBe(200);
    expect(JSON.stringify(response.body)).not.toContain("private-tavily-test-key");
    const storedKey = prisma.researchConnection.upsert.mock.calls[0][0].create.encryptedApiKey;
    expect(storedKey).toMatch(/^v1:/);
    expect(storedKey).not.toContain("private-tavily-test-key");
  });

  it("retains the saved Tavily key when the replacement field is omitted", async () => {
    process.env.AI_CREDENTIALS_SECRET = "f".repeat(64);
    prisma.researchConnection.findUnique.mockResolvedValue({
      encryptedApiKey: encryptAiApiKey("existing-tavily-test-key"),
    });
    prisma.researchConnection.upsert.mockResolvedValue({});
    const response = await request(app)
      .put("/api/ai/research-connection")
      .set("Cookie", sessionCookie())
      .send({});

    expect(response.status).toBe(200);
    expect(prisma.researchConnection.upsert.mock.calls[0][0].update).toEqual({});
    expect(JSON.stringify(response.body)).not.toContain("existing-tavily-test-key");
  });

  it("rejects invalid registration input", async () => {
    const response = await request(app).post("/api/auth/register").send({
      name: "A",
      email: "not-an-email",
      password: "short",
    });
    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
  });
});

describe("protected content API", () => {
  it("retrieves only the authenticated user's content with pagination", async () => {
    prisma.content.findMany.mockResolvedValue([]);
    prisma.content.count.mockResolvedValue(0);
    const response = await request(app).get("/api/content?page=2&pageSize=5").set("Cookie", sessionCookie());

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      success: true,
      items: [],
      pagination: { page: 2, pageSize: 5, total: 0 },
    });
    expect(prisma.content.findMany.mock.calls[0][0].where.userId).toBe("user-1");
  });

  it("validates generation requests before reserving AI usage", async () => {
    const response = await request(app).post("/api/content/generate").set("Cookie", sessionCookie()).send({});
    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("blocks saving content after the Free saved-post limit", async () => {
    prisma.content.findFirst.mockResolvedValue({ id: "post-1", userId: "user-1", isSaved: false });
    prisma.subscription.findUnique.mockResolvedValue({ plan: "FREE" });
    prisma.content.count.mockResolvedValue(10);
    const response = await request(app).post("/api/content/post-1/save").set("Cookie", sessionCookie());

    expect(response.status).toBe(402);
    expect(response.body.message).toContain("Saved post limit reached");
    expect(prisma.content.update).not.toHaveBeenCalled();
  });

  it("saves content within the plan limit", async () => {
    prisma.content.findFirst.mockResolvedValue({ id: "post-1", userId: "user-1", isSaved: false });
    prisma.subscription.findUnique.mockResolvedValue({ plan: "FREE" });
    prisma.content.count.mockResolvedValue(3);
    prisma.content.update.mockResolvedValue({ id: "post-1", isSaved: true });
    const response = await request(app).post("/api/content/post-1/save").set("Cookie", sessionCookie());

    expect(response.status).toBe(200);
    expect(response.body.content.isSaved).toBe(true);
  });
});

describe("service readiness", () => {
  it("accepts an empty initialized database", async () => {
    prisma.user.findFirst.mockResolvedValueOnce(null);
    await request(app).get("/api/ready").expect(200);
  });

  it("distinguishes a running process from database availability", async () => {
    prisma.user.findFirst.mockRejectedValueOnce(new Error("private detail"));
    const response = await request(app).get("/api/ready").expect(503);
    expect(response.text).not.toContain("private detail");
    await request(app).get("/api/health").expect(200);
  });
});

describe("opt-in Buffer scheduling",()=>{
 const post={id:"entry",text:"A test caption",updatedAt:new Date(),scheduledAt:new Date(Date.now()+3600000),status:"SCHEDULED",platform:"LinkedIn"};
 const input={key:"simulated-key",channelId:"channel",updatedAt:post.updatedAt.toISOString(),confirm:true};
 const channel={id:"channel",name:"test",service:"linkedin",type:"page",isLocked:false,isDisconnected:false,isQueuePaused:false};
 const send=(overrides={})=>request(app).post("/api/publishing/entry/queue").set("Cookie",sessionCookie()).send({...input,...overrides});
 const response=(data:unknown)=>Response.json({data});
 const upstream=vi.fn();
 beforeEach(()=>{
   vi.stubGlobal("fetch",upstream);
   prisma.calendarPost.findFirst.mockResolvedValue(post);
   prisma.calendarPost.updateMany.mockResolvedValue({count:1});
   upstream.mockResolvedValueOnce(response({channel}));
 });
 afterEach(()=>vi.unstubAllGlobals());
 it("requires explicit confirmation and an owned, current post",async()=>{
   await send({confirm:false}).expect(400);
   await send({updatedAt:new Date(0).toISOString()}).expect(409);
   prisma.calendarPost.findFirst.mockResolvedValue(null);
   await send().expect(404);
   expect(prisma.calendarPost.findFirst).toHaveBeenCalledWith({where:{id:"entry",userId:"user-1"}});
   expect(upstream).not.toHaveBeenCalled();
 });
 it("requires future dates and Instagram media",async()=>{
   prisma.calendarPost.findFirst.mockResolvedValueOnce({...post,scheduledAt:new Date(0)});
   await send().expect(400);
   prisma.calendarPost.findFirst.mockResolvedValueOnce({...post,platform:"Instagram"});
   await send().expect(400);
   expect(upstream).not.toHaveBeenCalled();
 });
 it("sends reviewed content and UTC time after acquiring an exclusive claim",async()=>{
   upstream.mockResolvedValueOnce(response({createPost:{post:{id:"remote",status:"scheduled"}}}));
   await send().expect(200);
   expect(JSON.parse(upstream.mock.calls[1][1].body).variables.input).toMatchObject({text:post.text,mode:"customScheduled",schedulingType:"automatic",dueAt:post.scheduledAt.toISOString()});
   expect(prisma.calendarPost.updateMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({delivery:null,updatedAt:post.updatedAt})}));
   expect(prisma.calendarPost.update).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({delivery:"scheduled",bufferId:"remote"})}));
   expect(JSON.stringify(prisma.calendarPost.update.mock.calls)).not.toContain(input.key);
 });
 it("blocks a concurrent queue request",async()=>{
   prisma.calendarPost.updateMany.mockResolvedValueOnce({count:0});
   await send().expect(409);
   expect(upstream).toHaveBeenCalledTimes(1);
 });
 it("never retries or clears a claim when the result is unknown",async()=>{
   upstream.mockRejectedValueOnce(new Error("timeout"));
   await send().expect(502);
   expect(prisma.calendarPost.updateMany).toHaveBeenCalledTimes(1);
   expect(upstream).toHaveBeenCalledTimes(2);
 });
 it("releases the claim on an explicit rejection",async()=>{
   upstream.mockResolvedValueOnce(response({createPost:{message:"invalid"}}));
   await send().expect(400);
   expect(prisma.calendarPost.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({data:{delivery:null,destination:null}}));
 });
});

describe("Saved Buffer connection",()=>{
  const apiKey="fake-buffer-test-key";
  const connect=()=>request(app).put("/api/publishing/connection").set("Cookie",sessionCookie()).send({key:apiKey});
  const channel={id:"x1",service:"twitter",name:"Test",type:"profile",isLocked:false,isDisconnected:false,isQueuePaused:false};
  const reply=(data:unknown)=>Response.json({data});
  beforeEach(()=>{process.env.AI_CREDENTIALS_SECRET="ab".repeat(32)});
  afterEach(()=>vi.unstubAllGlobals());
  it("verifies, encrypts and disconnects only the signed-in user's key",async()=>{
    vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(reply({account:{organizations:[{id:"o",name:"Test"}]}})).mockResolvedValueOnce(reply({channels:[channel]})));
    const r=await connect().expect(200);
    expect(r.body.channels[0].platform).toBe("X");
    expect(r.text).not.toContain(apiKey);
    const saved=prisma.bufferConnection.upsert.mock.calls[0][0];
    expect(saved.where.userId).toBe("user-1");
    expect(saved.create.encryptedApiKey).toMatch(/^v1:/);
    expect(JSON.stringify(saved)).not.toContain(apiKey);
    await request(app).delete("/api/publishing/connection").set("Cookie",sessionCookie()).expect(200);
    expect(prisma.bufferConnection.deleteMany).toHaveBeenCalledWith({where:{userId:"user-1"}});
  });
  it("does not overwrite the connection on rejection",async()=>{
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(null,{status:401})));
    await connect().expect(400);
    expect(prisma.bufferConnection.upsert).not.toHaveBeenCalled();
  });
  it("schedules X and refreshes delivery with the owner's stored key",async()=>{
    prisma.bufferConnection.findUnique.mockResolvedValue({encryptedApiKey:encryptAiApiKey(apiKey)});
    const post={id:"p",platform:"X",text:"Test",updatedAt:new Date(),scheduledAt:new Date(Date.now()+600000),status:"SCHEDULED"};
    prisma.calendarPost.findFirst.mockResolvedValueOnce(post).mockResolvedValueOnce({...post,bufferId:"b"});
    prisma.calendarPost.updateMany.mockResolvedValue({count:1});
    const f=vi.fn().mockResolvedValueOnce(reply({channel})).mockResolvedValueOnce(reply({createPost:{post:{id:"b",status:"scheduled"}}})).mockResolvedValueOnce(reply({post:{id:"b",status:"sent"}}));
    vi.stubGlobal("fetch",f);
    await request(app).post("/api/publishing/p/queue").set("Cookie",sessionCookie()).send({confirm:true,channelId:"x1",ai:true,updatedAt:post.updatedAt.toISOString()}).expect(200);
    expect(JSON.parse(f.mock.calls[1][1].body).variables.input.metadata.twitter.isAiGenerated).toBe(true);
    await request(app).post("/api/publishing/p/refresh").set("Cookie",sessionCookie()).send({}).expect(200);
    expect(f.mock.calls[2][1].headers.Authorization).toBe("Bearer "+apiKey);
    expect(prisma.calendarPost.update.mock.calls[1][0].data.status).toBe("PUBLISHED");
  });
});

describe("Background Buffer delivery",()=>{
  const post={id:"entry",userId:"user-1",bufferId:"remote",status:"SCHEDULED",delivery:"scheduled",scheduledAt:new Date(0),updatedAt:new Date()};
  beforeEach(()=>{
    process.env.AI_CREDENTIALS_SECRET="ab".repeat(32);
    prisma.calendarPost.findUnique.mockResolvedValue(post);
    prisma.bufferConnection.findUnique.mockResolvedValue({encryptedApiKey:encryptAiApiKey("test-key")});
  });
  afterEach(()=>vi.unstubAllGlobals());
  it("checks the saved post, then ignores repeated events after delivery",async()=>{
    const {checkDelivery}=await import("./routes/publishing");
    const f=vi.fn().mockResolvedValue(Response.json({data:{post:{id:"remote",status:"sent"}}}));
    vi.stubGlobal("fetch",f);
    const done={...post,delivery:"sent",status:"PUBLISHED"};
    prisma.calendarPost.update.mockResolvedValue(done);
    await checkDelivery({id:"entry",attempt:0});
    expect(prisma.calendarPost.update).toHaveBeenCalledWith({where:{id:"entry",updatedAt:post.updatedAt},data:{delivery:"sent",status:"PUBLISHED"}});
    prisma.calendarPost.findUnique.mockResolvedValue(done);
    await checkDelivery({id:"entry",attempt:0});
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("leaves failed lookups and disconnected accounts unchanged",async()=>{
    const {checkDelivery}=await import("./routes/publishing");
    const f=vi.fn().mockResolvedValue(new Response(null,{status:503}));
    vi.stubGlobal("fetch",f);
    await expect(checkDelivery({id:"entry",attempt:1})).rejects.toThrow();
    prisma.bufferConnection.findUnique.mockResolvedValue(null);
    await checkDelivery({id:"entry",attempt:2});
    expect(prisma.calendarPost.update).not.toHaveBeenCalled();
    expect(f).toHaveBeenCalledTimes(1);
  });
});

it("rejects forged Paystack events", async () => {
  vi.stubEnv("VERCEL_ENV","preview").stubEnv("PAYSTACK_SECRET_KEY","sk_test_dummy")
    .stubEnv("FRONTEND_URL","https://example.org").stubEnv("KES_PER_USD","130");
  try {
    await request(app).post("/api/payments/webhook").set("x-paystack-signature","a".repeat(128))
      .send({event:"charge.success"}).expect(401);
    await request(app).post("/api/subscription/checkout").set("Cookie",sessionCookie())
      .send({plan:"CREATOR",amount:1}).expect(409);
  } finally { vi.unstubAllEnvs(); }
});

it.each([["CREATOR",260000],["BUSINESS",637000],["AGENCY",936000]])("initializes %s checkout with M-PESA and card", async (plan, amount) => {
  vi.stubEnv("VERCEL_ENV","preview").stubEnv("PAYSTACK_SECRET_KEY","sk_test_dummy")
    .stubEnv("FRONTEND_URL","https://example.org").stubEnv("KES_PER_USD","130");
  const create = vi.fn();
  Object.assign(prisma, {payment: { create }});
  prisma.user.findUniqueOrThrow.mockResolvedValue({email:"buyer@example.com", subscription:null});
  const gateway = vi.fn(async (_url: string, options: RequestInit) => {
    const body = JSON.parse(String(options.body));
    return Response.json({status:true, data:{reference:body.reference, authorization_url:"https://checkout.paystack.com/test"}});
  });
  vi.stubGlobal("fetch",gateway);
  try {
    await request(app).post("/api/subscription/checkout").set("Cookie",sessionCookie())
      .send({plan,amount}).expect(200,{url:"https://checkout.paystack.com/test"});
    const { reference } = create.mock.calls[0][0].data;
    expect(JSON.parse(String(gateway.mock.calls[0][1].body))).toEqual({
      amount,reference,email:"buyer@example.com",currency:"KES",channels:["mobile_money","card"],
      callback_url:"https://example.org/app/subscription",
    });
  } finally {
    Reflect.deleteProperty(prisma,"payment");
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
});
