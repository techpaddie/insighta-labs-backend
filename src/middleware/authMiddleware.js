const User = require("../models/userModel");
const { verifyAccessToken } = require("../services/tokenService");
const { AppError } = require("../utils/errors");

function extractBearerToken(req) {
  const header = req.headers.authorization;
  if (!header || typeof header !== "string") {
    return null;
  }
  const [scheme, value] = header.split(" ");
  if (!scheme || scheme.toLowerCase() !== "bearer" || !value) {
    return null;
  }
  return value;
}

/**
 * Validates access JWT (signature + exp via jwt.verify), then loads the user from DB.
 * Role and activation state MUST come from the database — never trust JWT payload alone.
 */
async function requireAuth(req, res, next) {
  try {
    const token = extractBearerToken(req) || req.cookies?.access_token;
    if (!token) {
      throw new AppError("Authentication required", 401);
    }

    const payload = verifyAccessToken(token);
    if (!payload || !payload.sub) {
      throw new AppError("Invalid access token", 401);
    }

    const user = await User.findByPk(payload.sub);
    if (!user) {
      throw new AppError("Authentication required", 401);
    }
    if (!user.is_active) {
      throw new AppError("User is inactive", 403);
    }

    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}

module.exports = { requireAuth };
