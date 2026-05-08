const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const { Op } = require("sequelize");
const { v7: uuidv7 } = require("uuid");
const sequelize = require("../database/db");
const RefreshToken = require("../models/refreshTokenModel");
const { AppError } = require("../utils/errors");

const ACCESS_TOKEN_TTL_SECONDS = 3 * 60;
const REFRESH_TOKEN_TTL_SECONDS = 5 * 60;

function getJwtSecret() {
  return process.env.JWT_ACCESS_SECRET || "dev-access-secret-change-me";
}

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function createAccessToken(user) {
  return jwt.sign({ sub: user.id }, getJwtSecret(), {
    expiresIn: ACCESS_TOKEN_TTL_SECONDS
  });
}

async function createRefreshToken(user, options = {}) {
  const { transaction } = options;
  const rawToken = crypto.randomBytes(48).toString("hex");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_SECONDS * 1000);

  await RefreshToken.create(
    {
      id: uuidv7(),
      token_hash: hashToken(rawToken),
      user_id: user.id,
      expires_at: expiresAt,
      is_used: false,
      created_at: now.toISOString()
    },
    { transaction }
  );

  return rawToken;
}

async function issueTokenPair(user) {
  const access_token = createAccessToken(user);
  const refresh_token = await createRefreshToken(user);
  return {
    access_token,
    refresh_token,
    token_type: "Bearer",
    expires_in: ACCESS_TOKEN_TTL_SECONDS,
    refresh_expires_in: REFRESH_TOKEN_TTL_SECONDS
  };
}

/**
 * Single-use refresh rotation: claim row with an atomic UPDATE (works on SQLite + Postgres).
 * Only one concurrent request can transition is_used from false → true.
 */
async function rotateRefreshToken(rawToken, context = {}) {
  if (!rawToken || typeof rawToken !== "string") {
    throw new AppError("refresh_token is required", 401);
  }

  const tokenHash = hashToken(rawToken);

  return sequelize.transaction(async (transaction) => {
    const now = new Date();
    const [claimedCount] = await RefreshToken.update(
      {
        is_used: true,
        used_at: now,
        last_used_ip: context.ip || null,
        last_used_user_agent: context.userAgent || null
      },
      {
        where: {
          token_hash: tokenHash,
          is_used: false,
          revoked_at: null,
          expires_at: { [Op.gt]: now }
        },
        transaction
      }
    );

    if (claimedCount !== 1) {
      const replayRecord = await RefreshToken.findOne({
        where: { token_hash: tokenHash },
        attributes: ["user_id"],
        transaction
      });
      console.warn(
        JSON.stringify({
          event: "refresh_token_replay_or_invalid",
          user_id: replayRecord?.user_id || null,
          ip: context.ip || null,
          user_agent: context.userAgent || null,
          request_id: context.requestId || null
        })
      );
      throw new AppError("Invalid refresh token", 401);
    }

    const record = await RefreshToken.findOne({
      where: { token_hash: tokenHash },
      include: [{ association: "user", required: true }],
      transaction
    });

    if (!record || !record.user) {
      throw new AppError("Invalid refresh token", 401);
    }

    if (!record.user.is_active) {
      throw new AppError("User is inactive", 403);
    }

    const access_token = createAccessToken(record.user);
    const refresh_token = await createRefreshToken(record.user, { transaction });

    return {
      access_token,
      refresh_token,
      token_type: "Bearer",
      expires_in: ACCESS_TOKEN_TTL_SECONDS,
      refresh_expires_in: REFRESH_TOKEN_TTL_SECONDS
    };
  });
}

async function revokeRefreshToken(rawToken) {
  if (!rawToken || typeof rawToken !== "string") {
    return;
  }

  const tokenHash = hashToken(rawToken);
  const now = new Date();
  await RefreshToken.update(
    { revoked_at: now },
    {
      where: {
        token_hash: tokenHash,
        is_used: false,
        revoked_at: null,
        expires_at: { [Op.gt]: now }
      }
    }
  );
}

function verifyAccessToken(token) {
  try {
    return jwt.verify(token, getJwtSecret());
  } catch (error) {
    throw new AppError("Invalid access token", 401);
  }
}

module.exports = {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_TOKEN_TTL_SECONDS,
  issueTokenPair,
  rotateRefreshToken,
  revokeRefreshToken,
  verifyAccessToken
};
