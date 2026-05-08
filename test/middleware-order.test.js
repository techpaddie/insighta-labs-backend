const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { v7: uuidv7 } = require("uuid");

process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || "test-secret";

const sequelize = require("../src/database/db");
const app = require("../src/app");
const User = require("../src/models/userModel");
const RefreshToken = require("../src/models/refreshTokenModel");
const { issueTokenPair } = require("../src/services/tokenService");

async function resetUsers() {
  await RefreshToken.destroy({ where: {} });
  await User.destroy({ where: {} });
}

async function createAnalystUser() {
  const now = new Date().toISOString();
  return User.create({
    id: uuidv7(),
    github_id: `analyst-${Date.now()}-${Math.random()}`,
    username: "analyst_user_order",
    email: "analyst_order@example.com",
    avatar_url: "https://example.com/a.png",
    role: "analyst",
    is_active: true,
    last_login_at: now,
    created_at: now
  });
}

test.before(async () => {
  await sequelize.authenticate();
  await sequelize.sync();
  await resetUsers();
});

test.beforeEach(async () => {
  await resetUsers();
});

test.after(async () => {
  await resetUsers();
});

test("unauthenticated /api request fails auth before version check", async () => {
  const response = await request(app).get("/api/profiles");

  assert.equal(response.status, 401);
  assert.equal(response.body.status, "error");
  assert.equal(response.body.message, "Authentication required");
});

test("unauthenticated /api request with missing version still fails auth first", async () => {
  const response = await request(app).get("/api/profiles/export?format=csv");

  assert.equal(response.status, 401);
  assert.equal(response.body.status, "error");
  assert.equal(response.body.message, "Authentication required");
});

test("authenticated request without X-API-Version fails version before RBAC", async () => {
  const analyst = await createAnalystUser();
  const tokens = await issueTokenPair(analyst);

  const response = await request(app)
    .get("/api/profiles/export?format=csv")
    .set("Authorization", `Bearer ${tokens.access_token}`);

  assert.equal(response.status, 400);
  assert.equal(response.body.status, "error");
  assert.equal(response.body.message, "API version header required");
});

test("authenticated request with version reaches RBAC and denies analyst export", async () => {
  const analyst = await createAnalystUser();
  const tokens = await issueTokenPair(analyst);

  const response = await request(app)
    .get("/api/profiles/export?format=csv")
    .set("Authorization", `Bearer ${tokens.access_token}`)
    .set("X-API-Version", "1");

  assert.equal(response.status, 403);
  assert.equal(response.body.status, "error");
  assert.equal(response.body.message, "Insufficient permissions");
});
