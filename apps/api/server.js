// apps/api/server.js - HTTP composition for the customer-facing API.
const path = require("path");
const http = require("http");
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const { Server } = require("socket.io");

require("dotenv").config({
  path: process.env.DOTENV_CONFIG_PATH || path.join(__dirname, ".env"),
  // Production deployments must not inherit a stale NODE_ENV/JWT_SECRET from
  // an interactive shell. In dev/test, explicit process env wins.
  override: process.env.NODE_ENV === "production",
});

const authRoutes = require("./routes/auth");
const messageRoutes = require("./routes/messages");
const contactRoutes = require("./routes/contact");
const chatRoutes = require("./routes/chat");
const studioRoutes = require("./routes/studio");
const demoRoutes = require("./routes/demos");
const { studioAuth } = require("./middleware/studioAuth");
const { rateLimit } = require("./middleware/rateLimit");
const { errorHandler } = require("./middleware/errorMiddleware");
const registerSocketHandlers = require("./socket");
const {
  UPLOAD_DIR,
  cleanupUnreferencedUploads,
  startUploadCleanup,
} = require("./utils/uploadStorage");

function allowedOrigins() {
  const configured = (process.env.FRONTEND_URL || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (configured.length > 0) return configured;
  return ["http://localhost:5173", "http://127.0.0.1:5173"];
}

function buildApp() {
  const app = express();
  const origins = allowedOrigins();

  app.disable("x-powered-by");
  // One trusted reverse proxy is the normal deployment; do not trust a
  // client-supplied X-Forwarded-For unless the operator opts in.
  app.set("trust proxy", process.env.TRUST_PROXY === "1" ? 1 : false);

  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader(
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=()",
    );
    next();
  });

  app.use(
    cors({
      origin(origin, callback) {
        // Same-origin requests and server-to-server calls have no Origin.
        if (!origin || origins.includes(origin)) return callback(null, true);
        return callback(new Error("Origin not allowed"));
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req, res) => {
    const database = mongoose.connection.readyState === 1 ? "up" : "down";
    res.status(database === "up" ? 200 : 503).json({
      status: database === "up" ? "ok" : "degraded",
      database,
      uptime: Math.round(process.uptime()),
    });
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/messages", messageRoutes);
  app.use("/api/contact", contactRoutes);
  app.use("/api/chat", chatRoutes);
  app.use("/api/demos", demoRoutes);
  // The CRM Studio is server-to-server only: rate limit, then the service token.
  app.use(
    "/api/studio",
    rateLimit({ windowMs: 60 * 1000, max: 120 }),
    studioAuth,
    studioRoutes,
  );
  app.use(
    "/uploads",
    express.static(UPLOAD_DIR, {
      index: false,
      dotfiles: "deny",
      maxAge: "1y",
      immutable: true,
      setHeaders(res) {
        // Stored names are generated from an allow-listed MIME type; keep the
        // served type explicit and never let a browser guess.
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Content-Disposition", "inline");
      },
    }),
  );

  app.use((_req, res) => {
    res.status(404).json({ message: "Route not found" });
  });
  app.use(errorHandler);

  return app;
}

function createServer() {
  const app = buildApp();
  const server = http.createServer(app);
  const origins = allowedOrigins();
  const io = new Server(server, {
    cors: {
      origin: origins,
      methods: ["GET", "POST"],
      credentials: true,
    },
  });

  const stopUploadCleanup = startUploadCleanup();
  server.on("close", stopUploadCleanup);

  app.set("io", io);
  registerSocketHandlers(io);

  return { app, server, io };
}

async function connectDatabase(uri = process.env.MONGO_URI) {
  if (!uri) throw new Error("MONGO_URI is required");
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
  return mongoose.connection;
}

async function start() {
  const uri = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/meridian";
  await connectDatabase(uri);
  const { server } = createServer();
  const port = Number.parseInt(process.env.PORT || "2000", 10);
  // Production sits behind nginx, which is the only public listener; the API
  // itself must stay loopback unless the operator deliberately overrides HOST.
  const host =
    process.env.HOST ||
    (process.env.NODE_ENV === "production" ? "127.0.0.1" : "0.0.0.0");

  server.listen(port, host, () => {
    console.log(`Meridian website API listening on ${host}:${port}`);
  });

  cleanupUnreferencedUploads().catch((error) => {
    console.error("Upload cleanup failed:", error.message);
  });

  const shutdown = (signal) => {
    console.log(`${signal} received, shutting down`);
    server.close(() => {
      mongoose.disconnect().finally(() => process.exit(0));
    });
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));

  return server;
}

if (require.main === module) {
  const localMongo = /^mongodb:\/\/(127\.0\.0\.1|localhost)(:|\/)/.test(
    process.env.MONGO_URI || "",
  );

  // A production process must never fall back to the dev database. This is
  // the exact failure that let a local Mongo API serve live traffic.
  if (process.env.NODE_ENV === "production" && localMongo) {
    console.error(
      "Refusing to start production API with a localhost MONGO_URI; use the managed cluster URI.",
    );
    process.exit(1);
  }

  // Port 2000 is reserved for the PM2-managed production API. A local dev
  // process pointing at a local Mongo instance must not take it (and silently
  // serve production traffic from a dev database). Use PORT=2100 instead.
  const requestedPort = Number.parseInt(process.env.PORT || "2000", 10);
  if (
    process.env.NODE_ENV !== "production" &&
    requestedPort === 2000 &&
    localMongo &&
    process.env.ALLOW_LOCAL_PORT_2000 !== "1"
  ) {
    console.error(
      "Refusing to bind a local Mongo API to live port 2000; use PORT=2100.",
    );
    process.exit(1);
  }

  start().catch((error) => {
    console.error("Failed to start API:", error.message);
    process.exit(1);
  });
}

module.exports = { buildApp, createServer, connectDatabase, start, UPLOAD_DIR };
