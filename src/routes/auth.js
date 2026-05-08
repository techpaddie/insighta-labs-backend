const express = require("express");
const {
  githubAuthHandler,
  githubCallbackHandler,
  cliCallbackExchangeHandler,
  refreshHandler,
  logoutHandler,
  meHandler
} = require("../controllers/authController");
const { requireAuth } = require("../middleware/authMiddleware");

const router = express.Router();

router.get("/github", githubAuthHandler);
router.get("/github/callback", githubCallbackHandler);
router.post("/github/callback-exchange", cliCallbackExchangeHandler);
router.post("/refresh", refreshHandler);
router.post("/logout", logoutHandler);
router.get("/me", requireAuth, meHandler);

module.exports = router;
