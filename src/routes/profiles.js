const express = require("express");
const {
  createProfileHandler,
  getProfileByIdHandler,
  getAllProfilesHandler,
  searchProfilesHandler,
  exportProfilesCsvHandler,
  deleteProfileByIdHandler
} = require("../controllers/profileController");

const router = express.Router();

router.post("/", createProfileHandler);
router.get("/search", searchProfilesHandler);
router.get("/export", exportProfilesCsvHandler);
router.get("/:id", getProfileByIdHandler);
router.get("/", getAllProfilesHandler);
router.delete("/:id", deleteProfileByIdHandler);

module.exports = router;
