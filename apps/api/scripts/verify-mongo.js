// apps/api/scripts/verify-mongo.js - Safe production Mongo connectivity check.
// Prints only host/database/TLS/auth-presence; never the URI or credentials.
const path = require("path");
require("dotenv").config({
  path: process.env.DOTENV_CONFIG_PATH || path.join(__dirname, "..", ".env"),
  // The deployed env file wins over stale shell exports in production.
  override: process.env.NODE_ENV === "production",
});

const mongoose = require("mongoose");

function fail(message) {
  console.error(`❌ ${message}`);
  process.exitCode = 1;
}

function parseMongo(uri) {
  try {
    return new URL(uri);
  } catch {
    return null;
  }
}

async function main() {
  const uri = (process.env.MONGO_URI || "").trim();
  const production = process.env.NODE_ENV === "production";

  if (!uri) {
    fail("MONGO_URI is not set");
    return;
  }

  const parsed = parseMongo(uri);
  if (!parsed) {
    fail("MONGO_URI is not a valid MongoDB URL");
    return;
  }

  const host = parsed.hostname;
  const database = parsed.pathname.replace(/^\//, "") || "meridian";
  const srv = parsed.protocol === "mongodb+srv:";
  const tls = srv || /(?:^|[?&])(?:tls|ssl)=true(?:&|$)/i.test(parsed.search);
  const hasCredentials = Boolean(parsed.username && parsed.password);
  const localHost =
    host === "127.0.0.1" || host === "localhost" || host === "::1";

  if (production && localHost) {
    fail(
      "Production MONGO_URI points at localhost; use the managed cluster URI",
    );
    return;
  }
  if (production && !tls) {
    fail("Production MONGO_URI must use mongodb+srv or tls=true");
    return;
  }

  console.log(
    `🔗 Checking ${srv ? "mongodb+srv" : "mongodb"} host ${host}, database ${database}`,
  );
  console.log(
    `   credentials: ${hasCredentials ? "present" : "absent"}, TLS: ${tls ? "enabled" : "disabled"}`,
  );

  try {
    const connection = await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 45000,
    });
    const ping = await connection.connection.db.command({ ping: 1 });
    console.log(`✅ MongoDB reachable (ping ok=${ping.ok === 1 ? "1" : "0"})`);
    await mongoose.disconnect();
    process.exitCode = 0;
  } catch (error) {
    fail(`MongoDB connection failed: ${error.message}`);
    await mongoose.disconnect().catch(() => {});
  }
}

main().catch(async (error) => {
  fail(error.message);
  await mongoose.disconnect().catch(() => {});
});
