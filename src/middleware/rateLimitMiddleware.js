const { AppError } = require("../utils/errors");

function createRateLimiter({ windowMs, max, keyGenerator }) {
  const buckets = new Map();

  return function rateLimiter(req, res, next) {
    const key = keyGenerator(req);
    const now = Date.now();
    const current = buckets.get(key);

    if (!current || now > current.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    if (current.count >= max) {
      const retryAfterSeconds = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSeconds));
      return next(new AppError("Rate limit exceeded", 429));
    }

    current.count += 1;
    return next();
  };
}

function authRateKey(req) {
  const ip = req.ip || "unknown";
  const ua = req.header("user-agent") || "unknown";
  return `${ip}:${ua}`;
}

function apiRateKey(req) {
  return req.user?.id || req.ip || "unknown";
}

const authRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 10,
  keyGenerator: authRateKey
});

const apiRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  keyGenerator: apiRateKey
});

module.exports = {
  authRateLimiter,
  apiRateLimiter
};
