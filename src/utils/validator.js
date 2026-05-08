const { AppError } = require("./errors");

const LIST_QUERY_KEYS = new Set([
  "gender",
  "age_group",
  "country_id",
  "min_age",
  "max_age",
  "min_gender_probability",
  "min_country_probability",
  "sort_by",
  "order",
  "page",
  "limit"
]);

const SEARCH_QUERY_KEYS = new Set(["q", "page", "limit", "sort_by", "order"]);

const GENDERS = new Set(["male", "female"]);
const AGE_GROUPS = new Set(["child", "teenager", "adult", "senior"]);
const SORT_FIELDS = new Set(["age", "created_at", "gender_probability"]);
const ORDERS = new Set(["asc", "desc"]);

function validateNameInput(name) {
  if (name === undefined || name === null) {
    throw new AppError("name is required", 400);
  }

  if (typeof name !== "string") {
    throw new AppError("name must be a string", 422);
  }

  if (name.trim() === "") {
    throw new AppError("name cannot be empty", 400);
  }
}

function throwInvalidQuery(req, statusCode) {
  throw new AppError("Invalid query parameters", statusCode);
}

function isEmptyQueryValue(v) {
  return v === undefined || v === null || v === "";
}

function parseStrictInt(value, label, req) {
  if (isEmptyQueryValue(value)) {
    return undefined;
  }
  if (typeof value === "number") {
    if (!Number.isInteger(value)) {
      throwInvalidQuery(req, 422);
    }
    return value;
  }
  if (typeof value === "string") {
    const t = value.trim();
    if (!/^-?\d+$/.test(t)) {
      throwInvalidQuery(req, 422);
    }
    return parseInt(t, 10);
  }
  throwInvalidQuery(req, 422);
}

function parseStrictFloat01(value, req) {
  if (isEmptyQueryValue(value)) {
    return undefined;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throwInvalidQuery(req, 422);
    }
    return value;
  }
  if (typeof value === "string") {
    const t = value.trim();
    if (t === "") {
      return undefined;
    }
    if (!/^-?\d+(\.\d+)?$/.test(t)) {
      throwInvalidQuery(req, 422);
    }
    return parseFloat(t);
  }
  throwInvalidQuery(req, 422);
}

function assertKnownKeys(query, allowedSet, req) {
  for (const key of Object.keys(query)) {
    if (!allowedSet.has(key)) {
      throwInvalidQuery(req, 400);
    }
    const value = query[key];
    if (Array.isArray(value)) {
      throwInvalidQuery(req, 422);
    }
  }
}

function normalizeGender(value, req) {
  if (isEmptyQueryValue(value)) {
    return undefined;
  }
  if (typeof value !== "string") {
    throwInvalidQuery(req, 422);
  }
  const g = value.trim().toLowerCase();
  if (!GENDERS.has(g)) {
    throwInvalidQuery(req, 400);
  }
  return g;
}

function normalizeAgeGroup(value, req) {
  if (isEmptyQueryValue(value)) {
    return undefined;
  }
  if (typeof value !== "string") {
    throwInvalidQuery(req, 422);
  }
  const a = value.trim().toLowerCase();
  if (!AGE_GROUPS.has(a)) {
    throwInvalidQuery(req, 400);
  }
  return a;
}

function normalizeCountryId(value, req) {
  if (isEmptyQueryValue(value)) {
    return undefined;
  }
  if (typeof value !== "string") {
    throwInvalidQuery(req, 422);
  }
  const c = value.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(c)) {
    throwInvalidQuery(req, 400);
  }
  return c;
}

function normalizeSort(value, fallback, req) {
  if (isEmptyQueryValue(value)) {
    return fallback;
  }
  if (typeof value !== "string") {
    throwInvalidQuery(req, 422);
  }
  const s = value.trim().toLowerCase();
  if (!SORT_FIELDS.has(s)) {
    throwInvalidQuery(req, 400);
  }
  return s;
}

function normalizeOrder(value, fallback, req) {
  if (isEmptyQueryValue(value)) {
    return fallback;
  }
  if (typeof value !== "string") {
    throwInvalidQuery(req, 422);
  }
  const o = value.trim().toLowerCase();
  if (!ORDERS.has(o)) {
    throwInvalidQuery(req, 400);
  }
  return o;
}

function normalizePage(value, req) {
  const n = parseStrictInt(value, "page", req);
  if (n === undefined) {
    return 1;
  }
  if (n < 1) {
    throwInvalidQuery(req, 400);
  }
  return n;
}

function normalizeLimit(value, req) {
  const n = parseStrictInt(value, "limit", req);
  if (n === undefined) {
    return 10;
  }
  if (n < 1 || n > 50) {
    throwInvalidQuery(req, 400);
  }
  return n;
}

function normalizeProbabilityFloor(value, req) {
  const n = parseStrictFloat01(value, req);
  if (n === undefined) {
    return undefined;
  }
  if (n < 0 || n > 1) {
    throwInvalidQuery(req, 400);
  }
  return n;
}

function normalizeMinMaxAge(minRaw, maxRaw, req) {
  const minAge = parseStrictInt(minRaw, "min_age", req);
  const maxAge = parseStrictInt(maxRaw, "max_age", req);

  if (minAge !== undefined && (minAge < 0 || minAge > 150)) {
    throwInvalidQuery(req, 400);
  }
  if (maxAge !== undefined && (maxAge < 0 || maxAge > 150)) {
    throwInvalidQuery(req, 400);
  }
  if (minAge !== undefined && maxAge !== undefined && minAge > maxAge) {
    throwInvalidQuery(req, 400);
  }

  return { min_age: minAge, max_age: maxAge };
}

function validateProfileListQuery(query, req) {
  assertKnownKeys(query, LIST_QUERY_KEYS, req);

  const gender = normalizeGender(query.gender, req);
  const age_group = normalizeAgeGroup(query.age_group, req);
  const country_id = normalizeCountryId(query.country_id, req);
  const { min_age, max_age } = normalizeMinMaxAge(query.min_age, query.max_age, req);
  const min_gender_probability = normalizeProbabilityFloor(query.min_gender_probability, req);
  const min_country_probability = normalizeProbabilityFloor(query.min_country_probability, req);

  const sort_by = normalizeSort(query.sort_by, "created_at", req);
  const order = normalizeOrder(query.order, "desc", req);
  const page = normalizePage(query.page, req);
  const limit = normalizeLimit(query.limit, req);

  const filters = {};
  if (gender !== undefined) {
    filters.gender = gender;
  }
  if (age_group !== undefined) {
    filters.age_group = age_group;
  }
  if (country_id !== undefined) {
    filters.country_id = country_id;
  }
  if (min_age !== undefined) {
    filters.min_age = min_age;
  }
  if (max_age !== undefined) {
    filters.max_age = max_age;
  }
  if (min_gender_probability !== undefined) {
    filters.min_gender_probability = min_gender_probability;
  }
  if (min_country_probability !== undefined) {
    filters.min_country_probability = min_country_probability;
  }

  return {
    filters,
    sort_by,
    order,
    page,
    limit
  };
}

function validateProfileSearchQuery(query, req) {
  assertKnownKeys(query, SEARCH_QUERY_KEYS, req);

  if (query.q === undefined || query.q === null) {
    throwInvalidQuery(req, 400);
  }
  if (typeof query.q !== "string") {
    throwInvalidQuery(req, 422);
  }
  if (query.q.trim() === "") {
    throwInvalidQuery(req, 400);
  }

  const sort_by = normalizeSort(query.sort_by, "created_at", req);
  const order = normalizeOrder(query.order, "desc", req);
  const page = normalizePage(query.page, req);
  const limit = normalizeLimit(query.limit, req);

  return { sort_by, order, page, limit };
}

module.exports = {
  validateNameInput,
  validateProfileListQuery,
  validateProfileSearchQuery
};
