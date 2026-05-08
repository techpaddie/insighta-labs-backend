const { Readable } = require("stream");
const {
  createProfile,
  getProfileById,
  listProfiles,
  iterateProfilesForExport,
  deleteProfileById
} = require("../services/profileService");
const { parseNaturalLanguageQuery } = require("../services/queryParserService");
const {
  validateNameInput,
  validateProfileListQuery,
  validateProfileSearchQuery
} = require("../utils/validator");

function buildPageLink(req, page) {
  const origin = `${req.protocol}://${req.get("host")}`;
  const url = new URL(req.originalUrl, origin);
  url.searchParams.set("page", String(page));
  return url.toString();
}

function buildPaginatedResponse(req, result) {
  const total_pages = Math.max(1, Math.ceil(result.total / result.limit));
  const currentPage = result.page;

  return {
    status: "success",
    page: currentPage,
    limit: result.limit,
    total: result.total,
    total_pages,
    links: {
      self: buildPageLink(req, currentPage),
      next: currentPage < total_pages ? buildPageLink(req, currentPage + 1) : null,
      prev: currentPage > 1 ? buildPageLink(req, currentPage - 1) : null
    },
    data: result.data
  };
}

async function createProfileHandler(req, res, next) {
  try {
    const { name } = req.body;
    validateNameInput(name);

    const result = await createProfile(name);
    if (result.alreadyExists) {
      return res.status(200).json({
        status: "success",
        message: "Profile already exists",
        data: result.profile
      });
    }

    return res.status(201).json({
      status: "success",
      data: result.profile
    });
  } catch (error) {
    return next(error);
  }
}

async function getProfileByIdHandler(req, res, next) {
  try {
    const profile = await getProfileById(req.params.id);
    return res.status(200).json({
      status: "success",
      data: profile
    });
  } catch (error) {
    return next(error);
  }
}

async function getAllProfilesHandler(req, res, next) {
  try {
    const listQuery = { ...req.query };
    delete listQuery.format;
    const parsed = validateProfileListQuery(listQuery, req);
    const result = await listProfiles(parsed);
    return res.status(200).json(buildPaginatedResponse(req, result));
  } catch (error) {
    return next(error);
  }
}

async function searchProfilesHandler(req, res, next) {
  try {
    const pagination = validateProfileSearchQuery(req.query, req);
    const parsed = parseNaturalLanguageQuery(req.query.q);
    if (parsed.status === "error") {
      return res.status(400).json(parsed);
    }

    const result = await listProfiles({
      filters: parsed.filters,
      sort_by: pagination.sort_by,
      order: pagination.order,
      page: pagination.page,
      limit: pagination.limit
    });

    return res.status(200).json(buildPaginatedResponse(req, result));
  } catch (error) {
    return next(error);
  }
}

async function exportProfilesCsvHandler(req, res, next) {
  try {
    if (String(req.query.format || "").toLowerCase() !== "csv") {
      return res.status(400).json({ status: "error", message: "Unsupported export format" });
    }

    const exportQuery = { ...req.query };
    delete exportQuery.format;
    const parsed = validateProfileListQuery(exportQuery, req);

    const columns = [
      "id",
      "name",
      "gender",
      "gender_probability",
      "age",
      "age_group",
      "country_id",
      "country_name",
      "country_probability",
      "created_at"
    ];

    const escape = (value) => {
      const text = value == null ? "" : String(value);
      return `"${text.replace(/"/g, '""')}"`;
    };

    async function* csvLines() {
      yield `${columns.join(",")}\n`;
      for await (const row of iterateProfilesForExport(parsed)) {
        yield `${columns.map((key) => escape(row[key])).join(",")}\n`;
      }
    }

    res.status(200);
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", `attachment; filename="profiles_${timestamp}.csv"`);
    Readable.from(csvLines()).on("error", next).pipe(res).on("error", next);
  } catch (error) {
    return next(error);
  }
}

async function deleteProfileByIdHandler(req, res, next) {
  try {
    await deleteProfileById(req.params.id);
    return res.status(204).send();
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  createProfileHandler,
  getProfileByIdHandler,
  getAllProfilesHandler,
  searchProfilesHandler,
  exportProfilesCsvHandler,
  deleteProfileByIdHandler
};
