const express = require("express");
const cookieParser = require("cookie-parser");
const cors = require("cors");
const authRouter = require("./routes/auth");
const profilesRouter = require("./routes/profiles");
const { AppError, ExternalApiError } = require("./utils/errors");
const { requestLogger } = require("./middleware/loggingMiddleware");
const { authRateLimiter, apiRateLimiter } = require("./middleware/rateLimitMiddleware");
const { requireAuth } = require("./middleware/authMiddleware");
const { enforceApiRbac } = require("./middleware/rbacMiddleware");
const { requireApiVersion } = require("./middleware/versionMiddleware");
const { requireCsrfForCookieAuth } = require("./middleware/csrfMiddleware");
const { logoutHandler } = require("./controllers/authController");

const app = express();

/** Needed so req.ip reflects X-Forwarded-For when behind a reverse proxy */
app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS ?? 1) || 1);

app.use(requestLogger);

app.use(
  cors({
    origin(origin, callback) {
      const allowed = (process.env.FRONTEND_URLS || "http://localhost:5173")
        .split(",")
        .map((entry) => entry.trim())
        .filter(Boolean);

      if (!origin) {
        callback(null, true);
        return;
      }
      if (allowed.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error("Not allowed by CORS"));
    },
    credentials: true
  })
);

app.use(express.json());
app.use(cookieParser());
app.use(requireCsrfForCookieAuth);

app.use("/auth", authRateLimiter, authRouter);
app.post("/api/auth/logout", authRateLimiter, logoutHandler);
/**
 * /api — order matters:
 * - Auth first (JWT + DB user + is_active): avoids leaking version/RBAC semantics to anonymous clients.
 * - Rate limit keyed by authenticated user id (falls back to req.ip — correct after trust proxy).
 * - Version header then centralized RBAC.
 */
app.use("/api", requireAuth, apiRateLimiter, requireApiVersion, enforceApiRbac);
app.use("/api/profiles", profilesRouter);

app.use((req, res, next) => {
  next(new AppError("Route not found", 404));
});

app.use((error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  if (error instanceof ExternalApiError) {
    return res.status(502).json({
      status: "error",
      message: `${error.api} returned an invalid response`
    });
  }

  if (error instanceof AppError) {
    if (error.statusCode >= 500) {
      return res.status(500).json({
        status: "error",
        message: "Internal server error"
      });
    }

    return res.status(error.statusCode).json({
      status: "error",
      message: error.message
    });
  }

  return res.status(500).json({
    status: "error",
    message: "Internal server error"
  });
});

module.exports = app;
