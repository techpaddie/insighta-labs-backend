const {
  createWebGitHubAuthRequest,
  createCliGitHubAuthRequest,
  consumeOAuthState,
  getOAuthState,
  exchangeCodeForGitHubToken,
  fetchGitHubProfile,
  upsertUserFromGitHub
} = require("../services/authService");
const { issueTokenPair, rotateRefreshToken, revokeRefreshToken } = require("../services/tokenService");
const { AppError } = require("../utils/errors");
const crypto = require("crypto");

const REFRESH_EXPIRES_IN_SECONDS = 5 * 60;
const DEFAULT_WEB_REDIRECT_URL = "http://localhost:5173/dashboard";

function resolveMode(req) {
  const mode = String(req.query.mode || "").toLowerCase();
  if (mode !== "web" && mode !== "cli") {
    throw new AppError("mode must be 'web' or 'cli'", 400);
  }
  return mode;
}

function setAuthCookies(res, tokenPair, csrfToken) {
  const secure = String(process.env.COOKIE_SECURE || "false").toLowerCase() === "true";
  const sameSite = process.env.COOKIE_SAMESITE || (secure ? "none" : "lax");
  res.cookie("access_token", tokenPair.access_token, {
    httpOnly: true,
    sameSite,
    secure,
    path: "/",
    maxAge: 3 * 60 * 1000
  });
  res.cookie("refresh_token", tokenPair.refresh_token, {
    httpOnly: true,
    sameSite,
    secure,
    path: "/",
    maxAge: 5 * 60 * 1000
  });
  res.cookie("csrf_token", csrfToken, {
    httpOnly: false,
    sameSite,
    secure,
    path: "/",
    maxAge: 5 * 60 * 1000
  });
}

function clearAuthCookies(res) {
  res.clearCookie("access_token");
  res.clearCookie("refresh_token");
  res.clearCookie("csrf_token");
}

async function githubAuthHandler(req, res, next) {
  try {
    const mode = resolveMode(req);
    let redirectUrl;
    if (mode === "web") {
      ({ redirectUrl } = await createWebGitHubAuthRequest());
    } else {
      const { state, code_challenge, redirect_uri } = req.query;
      ({ redirectUrl } = await createCliGitHubAuthRequest({
        state: String(state || ""),
        code_challenge: String(code_challenge || ""),
        redirect_uri: String(redirect_uri || "")
      }));
    }
    return res.redirect(302, redirectUrl);
  } catch (error) {
    return next(error);
  }
}

async function githubCallbackHandler(req, res, next) {
  try {
    const { state, code } = req.query;
    if (!state || !code) {
      throw new AppError("Missing OAuth callback parameters", 400);
    }

    const statePayload = await getOAuthState(String(state));
    if (statePayload.auth_mode === "cli") {
      const redirectUrl = new URL(statePayload.redirect_uri);
      redirectUrl.searchParams.set("code", String(code));
      redirectUrl.searchParams.set("state", String(state));
      return res.redirect(302, redirectUrl.toString());
    }

    if (statePayload.auth_mode === "web") {
      const consumed = await consumeOAuthState(String(state), "web");
      const githubToken = await exchangeCodeForGitHubToken(String(code), consumed.code_verifier);
      const githubProfile = await fetchGitHubProfile(githubToken);
      const user = await upsertUserFromGitHub(githubProfile);
      const tokenPair = await issueTokenPair(user);
      const csrfToken = crypto.randomBytes(24).toString("hex");
      setAuthCookies(res, tokenPair, csrfToken);
      const frontendUrl = process.env.FRONTEND_URL || DEFAULT_WEB_REDIRECT_URL;
      return res.redirect(302, frontendUrl);
    }

    throw new AppError("Invalid OAuth mode", 400);
  } catch (error) {
    return next(error);
  }
}

async function cliCallbackExchangeHandler(req, res, next) {
  try {
    const { state, code, code_verifier } = req.body || {};
    if (!state || !code || !code_verifier) {
      throw new AppError("Missing OAuth exchange parameters", 400);
    }

    await consumeOAuthState(String(state), "cli");
    const githubToken = await exchangeCodeForGitHubToken(String(code), String(code_verifier));
    const githubProfile = await fetchGitHubProfile(githubToken);
    const user = await upsertUserFromGitHub(githubProfile);
    console.log("CLI user persisted:", user.username);
    const tokenPair = await issueTokenPair(user);

    return res.status(200).json({
      status: "success",
      data: {
        ...tokenPair,
        username: user.username
      }
    });
  } catch (error) {
    return next(error);
  }
}

async function refreshHandler(req, res, next) {
  try {
    const refreshToken = req.body?.refresh_token || req.cookies?.refresh_token;
    const tokenPair = await rotateRefreshToken(refreshToken, {
      ip: req.ip,
      userAgent: req.header("user-agent") || "unknown",
      requestId: req.requestId
    });

    if (req.cookies?.refresh_token && !req.body?.refresh_token) {
      const csrfToken = crypto.randomBytes(24).toString("hex");
      setAuthCookies(res, tokenPair, csrfToken);
      return res.status(200).json({
        status: "success",
        data: {
          expires_in: tokenPair.expires_in,
          refresh_expires_in: REFRESH_EXPIRES_IN_SECONDS,
          csrf_token: csrfToken
        }
      });
    }

    return res.status(200).json({
      status: "success",
      data: tokenPair
    });
  } catch (error) {
    return next(error);
  }
}

async function logoutHandler(req, res, next) {
  try {
    const refreshToken = req.body?.refresh_token || req.cookies?.refresh_token;
    await revokeRefreshToken(refreshToken);
    clearAuthCookies(res);
    return res.status(200).json({
      status: "success",
      message: "Logged out"
    });
  } catch (error) {
    return next(error);
  }
}

async function meHandler(req, res, next) {
  try {
    if (!req.user) {
      throw new AppError("Authentication required", 401);
    }
    return res.status(200).json({
      status: "success",
      data: {
        id: req.user.id,
        username: req.user.username,
        role: req.user.role,
        is_active: req.user.is_active
      }
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  githubAuthHandler,
  githubCallbackHandler,
  cliCallbackExchangeHandler,
  refreshHandler,
  logoutHandler,
  meHandler
};
