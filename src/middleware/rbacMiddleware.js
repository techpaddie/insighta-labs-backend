const { AppError } = require("../utils/errors");

const PERMISSIONS = {
  admin: ["profiles:create", "profiles:delete", "profiles:read", "profiles:export"],
  analyst: ["profiles:read"]
};

function getRequiredCapability(req) {
  if (req.path === "/profiles/export" && req.method === "GET") {
    return "profiles:export";
  }
  if (req.path === "/profiles" && req.method === "POST") {
    return "profiles:create";
  }
  if (req.path.startsWith("/profiles") && req.method === "DELETE") {
    return "profiles:delete";
  }
  if (req.path.startsWith("/profiles") && req.method === "GET") {
    return "profiles:read";
  }
  return null;
}

function enforceApiRbac(req, res, next) {
  const user = req.user;
  if (!user) {
    return next(new AppError("Authentication required", 401));
  }

  const capability = getRequiredCapability(req);
  if (!capability) {
    return next(new AppError("Insufficient permissions", 403));
  }

  const allowed = PERMISSIONS[user.role] || [];
  if (allowed.includes(capability)) {
    return next();
  }

  return next(new AppError("Insufficient permissions", 403));
}

module.exports = { enforceApiRbac };
