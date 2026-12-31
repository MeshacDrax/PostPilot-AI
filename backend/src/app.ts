import { webhook } from "./routes/payments";
import { syncDelivery } from "./routes/delivery";
import path from "node:path";
import { existsSync } from "node:fs";
import "./config/loadEnv";
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { healthController, readinessController } from "./controllers/health";
import { requireAuth } from "./middleware/auth";
import aiRoutes from "./routes/ai";
import authRoutes from "./routes/auth";
import contentRoutes from "./routes/content";
import workspaceRoutes from "./routes/workspace";
import publishingRoutes from "./routes/publishing";
import { errorHandler } from "./utils/http";

const app = express();
const frontendUrl = process.env.FRONTEND_URL ?? "http://localhost:5173";

app.disable("x-powered-by");
if (process.env.VERCEL) app.set("trust proxy", 1);
app.use(helmet());
app.use(cors({ origin: frontendUrl, credentials: true }));
app.post("/api/payments/webhook", express.raw({ type: "application/json", limit: "128kb" }), webhook);
app.use(express.json({ limit: "32kb" }));
app.use(cookieParser());
app.use(
  "/api",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 200,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { success: false, message: "Too many requests. Please try again later." },
  }),
);
app.get("/api/health", healthController);
if (process.env.VERCEL && !process.env.DATABASE_URL) {
  app.use("/api", (_req, res) => res.status(503).json({
    success: false, message: "Account services are awaiting database setup. Please try again later.",
  }));
}
app.get("/api/ready", readinessController);
app.post("/api/sync-delivery", syncDelivery);
app.use("/api/auth", authRoutes);
app.use("/api/ai", requireAuth, aiRoutes);
app.use("/api/publishing", requireAuth, publishingRoutes);
app.use("/api", requireAuth, workspaceRoutes);
app.use("/api/content", requireAuth, contentRoutes);
if (process.env.SERVE_FRONTEND === "true") {
  const root = path.resolve(process.cwd(), "../frontend/dist");
  const index = path.join(root, "index.html");
  if (!existsSync(index)) throw new Error("Build the frontend before starting with SERVE_FRONTEND=true.");
  // Keep the page policy strict. Only the inference worker loads model weights and WASM.
  app.use(/^\/assets\/writer\.worker-[\w-]+\.js$/, helmet.contentSecurityPolicy({
    directives:{
      scriptSrc:["'self'", "'wasm-unsafe-eval'", "https://cdn.jsdelivr.net"],
      connectSrc:["'self'", "https://huggingface.co", "https://*.huggingface.co", "https://*.hf.co", "https://cdn.jsdelivr.net"],
    },
  }));
  app.use(express.static(root));
  app.get(["/", "/login", "/register", "/forgot-password", "/app", "/app/*"], (_req, res) => {
    res.sendFile(index);
  });
}

app.use((_req, res) => res.status(404).json({ success: false, message: "Endpoint not found." }));
app.use(errorHandler);

export default app;
