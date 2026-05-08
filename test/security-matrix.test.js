const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { v7: uuidv7 } = require("uuid");

process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || "test-secret";
process.env.GITHUB_CLIENT_ID = process.env.GITHUB_CLIENT_ID || "test-client-id";
process.env.GITHUB_REDIRECT_URI =
  process.env.GITHUB_REDIRECT_URI || "http://localhost:3000/auth/github/callback";

const sequelize = require("../src/database/db");
const app = require("../src/app");
const Profile = require("../src/models/profileModel");
const User = require("../src/models/userModel");
const RefreshToken = require("../src/models/refreshTokenModel");
const OAuthState = require("../src/models/oauthStateModel");
const { issueTokenPair } = require("../src/services/tokenService");

async function resetTables() {
  await RefreshToken.destroy({ where: {} });
  await OAuthState.destroy({ where: {} });
  await Profile.destroy({ where: {} });
  await User.destroy({ where: {} });
}

async function createUser(role) {
  const now = new Date().toISOString();
  return User.create({
    id: uuidv7(),
    github_id: `${role}-${Date.now()}-${Math.random()}`,
    username: `${role}_user`,
    email: `${role}@example.com`,
    avatar_url: "https://example.com/avatar.png",
    role,
    is_active: true,
    last_login_at: now,
    created_at: now
  });
}

test.before(async () => {
  await sequelize.authenticate();
  await sequelize.sync();
  await resetTables();
});

test.beforeEach(async () => {
  await resetTables();
});

test.after(async () => {
  await resetTables();
  await sequelize.close();
});

test("auth mode is required for GitHub OAuth init", async () => {
  const response = await request(app).get("/auth/github");

  assert.equal(response.status, 400);
  assert.equal(response.body.status, "error");
  assert.match(response.body.message, /mode must be 'web' or 'cli'/i);
});

test("csrf guard rejects missing token and allows matching token", async () => {
  const rejectResponse = await request(app)
    .post("/auth/logout")
    .set("Cookie", ["refresh_token=dummy-refresh", "csrf_token=known-csrf"]);

  assert.equal(rejectResponse.status, 403);
  assert.equal(rejectResponse.body.status, "error");
  assert.equal(rejectResponse.body.message, "Invalid CSRF token");

  const allowResponse = await request(app)
    .post("/auth/logout")
    .set("Cookie", ["refresh_token=dummy-refresh", "csrf_token=known-csrf"])
    .set("x-csrf-token", "known-csrf");

  assert.equal(allowResponse.status, 200);
  assert.equal(allowResponse.body.status, "success");
});

test("refresh token replay is rejected on second use", async () => {
  const user = await createUser("admin");
  const tokenPair = await issueTokenPair(user);

  const first = await request(app).post("/auth/refresh").send({
    refresh_token: tokenPair.refresh_token
  });

  assert.equal(first.status, 200);
  assert.equal(first.body.status, "success");
  assert.ok(first.body.data.access_token);
  assert.ok(first.body.data.refresh_token);
  assert.equal(first.body.data.expires_in, 180);
  assert.equal(first.body.data.refresh_expires_in, 300);

  const second = await request(app).post("/auth/refresh").send({
    refresh_token: tokenPair.refresh_token
  });

  assert.equal(second.status, 401);
  assert.equal(second.body.status, "error");
  assert.equal(second.body.message, "Invalid refresh token");
});

test("export RBAC blocks analyst and allows admin", async () => {
  const now = new Date().toISOString();
  await Profile.create({
    id: uuidv7(),
    name: "john",
    gender: "male",
    gender_probability: 0.9,
    age: 30,
    age_group: "adult",
    country_id: "US",
    country_name: "United States",
    country_probability: 0.8,
    created_at: now
  });

  const analyst = await createUser("analyst");
  const admin = await createUser("admin");
  const analystTokens = await issueTokenPair(analyst);
  const adminTokens = await issueTokenPair(admin);

  const denied = await request(app)
    .get("/api/profiles/export?format=csv")
    .set("Authorization", `Bearer ${analystTokens.access_token}`)
    .set("X-API-Version", "1");

  assert.equal(denied.status, 403);
  assert.equal(denied.body.status, "error");
  assert.equal(denied.body.message, "Insufficient permissions");

  const allowed = await request(app)
    .get("/api/profiles/export?format=csv")
    .set("Authorization", `Bearer ${adminTokens.access_token}`)
    .set("X-API-Version", "1");

  assert.equal(allowed.status, 200);
  assert.match(allowed.headers["content-type"], /text\/csv/i);
  assert.match(String(allowed.text), /^id,name,gender,/);
});
