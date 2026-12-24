const test = require("node:test");
const { before, beforeEach, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");

const {
  request,
  setupTestDb,
  teardownTestDb,
  resetDb,
  createApp,
  createTestUser,
  authHeader,
} = require("./helpers");
const CrmHandoff = require("../models/CrmHandoff");
const { hashToken } = require("../utils/tokens");

const UPLOADS_DIR = path.join(__dirname, "..", "uploads");
const STUDIO_HEADER = {
  "x-meridian-studio-token": process.env.STUDIO_API_TOKEN,
};

let app;

before(async () => {
  await setupTestDb();
  app = createApp();
});

beforeEach(async () => {
  await resetDb();
});

after(async () => {
  await teardownTestDb();
});

test("smoke: password login, session identity, CRM handoff and studio inspection", async () => {
  const { user, password } = await createTestUser({
    email: "smoke-crm@example.com",
    password: "SmokePassword123!",
    access: { canAccessCrm: true },
  });

  const login = await request(app)
    .post("/api/auth/login")
    .send({ email: "smoke-crm@example.com", password });
  assert.equal(login.status, 200);
  assert.ok(login.body.token);

  const me = await request(app)
    .get("/api/auth/me")
    .set(authHeader(login.body.token));
  assert.equal(me.status, 200);
  assert.equal(me.body.email, "smoke-crm@example.com");

  const handoff = await request(app)
    .post("/api/auth/crm-handoff")
    .set(authHeader(login.body.token));
  assert.equal(handoff.status, 200);
  assert.equal(handoff.body.crmOrigin, process.env.CRM_URL);
  assert.ok(handoff.body.code);

  const stored = await CrmHandoff.findOne({ userId: user._id });
  assert.equal(stored.codeHash, hashToken(handoff.body.code));
  assert.notEqual(stored.codeHash, handoff.body.code);

  const inspected = await request(app)
    .post("/api/studio/sso/inspect")
    .set(STUDIO_HEADER)
    .send({ code: handoff.body.code });
  assert.equal(inspected.status, 200);
  assert.equal(inspected.body.email, "smoke-crm@example.com");
  assert.equal(inspected.body.crmAccess, true);
});

test("smoke: login rate limit returns 429 and Retry-After", async () => {
  const previous = process.env.RATE_LIMIT_DISABLED;
  process.env.RATE_LIMIT_DISABLED = "false";
  try {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const response = await request(app)
        .post("/api/auth/login")
        .set("X-Forwarded-For", "203.0.113.201")
        .send({
          email: "missing-rate@example.com",
          password: "WrongPassword123!",
        });
      assert.equal(response.status, 401);
    }

    const limited = await request(app)
      .post("/api/auth/login")
      .set("X-Forwarded-For", "203.0.113.201")
      .send({
        email: "missing-rate@example.com",
        password: "WrongPassword123!",
      });
    assert.equal(limited.status, 429);
    assert.ok(limited.headers["retry-after"]);
  } finally {
    if (previous === undefined) delete process.env.RATE_LIMIT_DISABLED;
    else process.env.RATE_LIMIT_DISABLED = previous;
  }
});

test("smoke: authenticated upload is stored and served from /uploads", async () => {
  const { token } = await createTestUser({ name: "Upload Smoke" });
  const upload = await request(app)
    .post("/api/chat/upload")
    .set(authHeader(token))
    .attach("file", Buffer.from("smoke-png-bytes"), {
      filename: "smoke.png",
      contentType: "image/png",
    });

  assert.equal(upload.status, 200);
  assert.match(upload.body.attachment.url, /\/uploads\/[A-Za-z0-9._-]+\.png$/);
  const filename = path.basename(upload.body.attachment.url);
  try {
    const served = await request(app).get(`/uploads/${filename}`);
    assert.equal(served.status, 200);
    assert.match(served.headers["content-type"], /^image\/png/);
    assert.equal(served.headers["x-content-type-options"], "nosniff");
    assert.ok(served.body.length > 0);
  } finally {
    await fs.unlink(path.join(UPLOADS_DIR, filename)).catch(() => {});
  }
});
