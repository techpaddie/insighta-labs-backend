const { AppError } = require("../utils/errors");

function hasBearerAuth(req) {
  const header = req.headers.authorization;
  return typeof header === "string" && header.toLowerCase().startsWith("bearer ");
}

function requireCsrfForCookieAuth(req, res, next) {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
    return next();
  }

  const hasCookieSession = Boolean(req.cookies?.refresh_token || req.cookies?.access_token);
  if (!hasCookieSession || hasBearerAuth(req)) {
    return next();
  }

  const headerToken = req.header("x-csrf-token");
  const cookieToken = req.cookies?.csrf_token;
  if (!headerToken || !cookieToken || headerToken !== cookieToken) {
    return next(new AppError("Invalid CSRF token", 403));
  }

  return next();
}

module.exports = { requireCsrfForCookieAuth };
