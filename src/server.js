require("dotenv").config();
const fs = require("fs");
const path = require("path");
const { Op } = require("sequelize");
const app = require("./app");
const sequelize = require("./database/db");

// Ensure data directory exists
const dataDir = path.join(__dirname, "..", "..", "data");
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}
const Profile = require("./models/profileModel");
require("./models/userModel");
require("./models/refreshTokenModel");
require("./models/oauthStateModel");
const { getCountryNameByIso } = require("./utils/countryLookup");
const { cleanupExpiredOAuthStates } = require("./services/authService");

const PORT = process.env.PORT || 3000;

async function backfillCountryNames() {
  const rows = await Profile.findAll({
    where: {
      [Op.or]: [{ country_name: null }, { country_name: "" }]
    }
  });
  for (const row of rows) {
    const name = getCountryNameByIso(row.country_id);
    await row.update({ country_name: name || row.country_id });
  }
}

async function startServer() {
  try {
    await sequelize.authenticate();
    await sequelize.query("PRAGMA foreign_keys = OFF");
    await sequelize.sync();
    await sequelize.query("PRAGMA foreign_keys = ON");
    await backfillCountryNames();
    await cleanupExpiredOAuthStates();
    const cleanupMs = Number(process.env.OAUTH_STATE_CLEANUP_INTERVAL_MS ?? 15 * 60 * 1000);
    const timer = setInterval(() => {
      cleanupExpiredOAuthStates().catch(() => {});
    }, cleanupMs);
    if (typeof timer.unref === "function") {
      timer.unref();
    }

    app.listen(PORT, () => {
      console.log(`Profiles API server running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Failed to start server:", error.message);
    process.exit(1);
  }
}

startServer();
