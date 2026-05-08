const axios = require("axios");
const crypto = require("crypto");
const { Op } = require("sequelize");
const { v7: uuidv7 } = require("uuid");
const OAuthState = require("../models/oauthStateModel");
const User = require("../models/userModel");
const { AppError } = require("../utils/errors");

function base64UrlEncode(buffer) {
  return buffer.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function createPkce() {
  const code_verifier = base64UrlEncode(crypto.randomBytes(48));
  const hash = crypto.createHash("sha256").update(code_verifier).digest();
  const code_challenge = base64UrlEncode(hash);
  return { code_verifier, code_challenge };
}

function buildGitHubAuthorizeUrl({ state, code_challenge }) {
  const params = new URLSearchParams({
    client_id: process.env.GITHUB_CLIENT_ID,
    redirect_uri: process.env.GITHUB_REDIRECT_URI,
    state,
    scope: process.env.GITHUB_SCOPE || "read:user user:email",
    code_challenge,
    code_challenge_method: "S256"
  });
  const authorizeBase = process.env.GITHUB_OAUTH_AUTHORIZE_URL || "https://github.com/login/oauth/authorize";
  return `${authorizeBase}?${params.toString()}`;
}

async function createWebGitHubAuthRequest() {
  if (!process.env.GITHUB_CLIENT_ID || !process.env.GITHUB_REDIRECT_URI) {
    throw new AppError("GitHub OAuth is not configured", 500);
  }

  const state = base64UrlEncode(crypto.randomBytes(24));
  const { code_verifier, code_challenge } = createPkce();
  const now = new Date();
  const ttlMs =
    Number(process.env.OAUTH_STATE_TTL_MS) > 0
      ? Number(process.env.OAUTH_STATE_TTL_MS)
      : 5 * 60 * 1000;
  await cleanupExpiredOAuthStates();
  const expiresAt = new Date(now.getTime() + ttlMs);

  await OAuthState.create({
    state,
    code_verifier,
    auth_mode: "web",
    redirect_uri: null,
    expires_at: expiresAt,
    created_at: now.toISOString()
  });

  return { redirectUrl: buildGitHubAuthorizeUrl({ state, code_challenge }) };
}

async function createCliGitHubAuthRequest({ state, code_challenge, redirect_uri }) {
  if (!process.env.GITHUB_CLIENT_ID || !process.env.GITHUB_REDIRECT_URI) {
    throw new AppError("GitHub OAuth is not configured", 500);
  }
  if (!state || !code_challenge || !redirect_uri) {
    throw new AppError("Missing cli OAuth parameters", 400);
  }

  await cleanupExpiredOAuthStates();
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
  await OAuthState.upsert({
    state,
    code_verifier: null,
    auth_mode: "cli",
    redirect_uri,
    expires_at: expiresAt,
    created_at: new Date().toISOString()
  });

  return {
    redirectUrl: buildGitHubAuthorizeUrl({ state, code_challenge })
  };
}

async function exchangeCodeForGitHubToken(code, codeVerifier) {
  const tokenUrl = process.env.GITHUB_OAUTH_TOKEN_URL || "https://github.com/login/oauth/access_token";
  const payload = {
    client_id: process.env.GITHUB_CLIENT_ID,
    redirect_uri: process.env.GITHUB_REDIRECT_URI,
    code,
    code_verifier: codeVerifier
  };

  if (process.env.GITHUB_CLIENT_SECRET) {
    payload.client_secret = process.env.GITHUB_CLIENT_SECRET;
  }

  const response = await axios.post(tokenUrl, payload, {
    headers: { Accept: "application/json" }
  });

  if (!response.data || !response.data.access_token) {
    throw new AppError("GitHub token exchange failed", 401);
  }
  return response.data.access_token;
}

async function fetchGitHubProfile(accessToken) {
  const [profileResponse, emailsResponse] = await Promise.all([
    axios.get("https://api.github.com/user", {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" }
    }),
    axios.get("https://api.github.com/user/emails", {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" }
    })
  ]);

  const profile = profileResponse.data;
  const emails = Array.isArray(emailsResponse.data) ? emailsResponse.data : [];
  const primaryEmail =
    emails.find((entry) => entry.primary && entry.verified)?.email ||
    emails.find((entry) => entry.verified)?.email ||
    null;

  if (!profile || !profile.id || !profile.login) {
    throw new AppError("GitHub profile fetch failed", 401);
  }

  return {
    github_id: String(profile.id),
    username: profile.login,
    email: primaryEmail,
    avatar_url: profile.avatar_url || null
  };
}

const OAUTH_STATE_ERROR = "Invalid or expired OAuth state";

async function cleanupExpiredOAuthStates() {
  await OAuthState.destroy({
    where: { expires_at: { [Op.lt]: new Date() } }
  });
}

async function consumeOAuthState(state, expectedMode) {
  const record = await OAuthState.findByPk(state);
  if (!record) {
    throw new AppError(OAUTH_STATE_ERROR, 401);
  }
  if (expectedMode && record.auth_mode !== expectedMode) {
    throw new AppError(OAUTH_STATE_ERROR, 401);
  }

  if (new Date(record.expires_at).getTime() < Date.now()) {
    await OAuthState.destroy({ where: { state } });
    throw new AppError(OAUTH_STATE_ERROR, 401);
  }

  await OAuthState.destroy({ where: { state } });
  return {
    code_verifier: record.code_verifier,
    auth_mode: record.auth_mode,
    redirect_uri: record.redirect_uri
  };
}

async function getOAuthState(state, expectedMode) {
  const record = await OAuthState.findByPk(state);
  if (!record) {
    throw new AppError(OAUTH_STATE_ERROR, 401);
  }
  if (expectedMode && record.auth_mode !== expectedMode) {
    throw new AppError(OAUTH_STATE_ERROR, 401);
  }
  if (new Date(record.expires_at).getTime() < Date.now()) {
    await OAuthState.destroy({ where: { state } });
    throw new AppError(OAUTH_STATE_ERROR, 401);
  }
  return {
    state: record.state,
    auth_mode: record.auth_mode,
    redirect_uri: record.redirect_uri
  };
}

async function upsertUserFromGitHub(profile) {
  const nowIso = new Date().toISOString();
  const existing = await User.findOne({ where: { github_id: profile.github_id } });
  if (existing) {
    await existing.update({
      username: profile.username,
      email: profile.email,
      avatar_url: profile.avatar_url,
      last_login_at: nowIso
    });
    return existing;
  }

  return User.create({
    id: uuidv7(),
    github_id: profile.github_id,
    username: profile.username,
    email: profile.email,
    avatar_url: profile.avatar_url,
    role: "analyst",
    is_active: true,
    last_login_at: nowIso,
    created_at: nowIso
  });
}

module.exports = {
  createWebGitHubAuthRequest,
  createCliGitHubAuthRequest,
  consumeOAuthState,
  getOAuthState,
  cleanupExpiredOAuthStates,
  exchangeCodeForGitHubToken,
  fetchGitHubProfile,
  upsertUserFromGitHub
};
