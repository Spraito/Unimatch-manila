/**
 * UniMatch PH — Express + EJS web server (migrated from Flask/SQLite to Node.js).
 */
import "./env.js";
import fs from "node:fs";
import path from "node:path";
import compression from "compression";
import express, { type NextFunction, type Request, type Response } from "express";
import session from "express-session";
import {
  loadAccountsFromPostgres,
  loadPersistedAccounts,
} from "./accountPersistence.js";
import { getProfile, getUser } from "./accounts.js";
import { registerSessionRevoker } from "./adminAccounts.js";
import {
  CRITERION_LABELS,
  DEFAULT_WEIGHTS,
  FORMULA,
  UNKNOWN_POLICY,
  parseWeights,
} from "./algorithms/matching.js";
import {
  initCatalogStoreFromBaseline,
  listPublishedCatalogUniversities,
  loadCatalogFromPostgres,
  loadPersistedCatalogLocal,
} from "./catalogStore.js";
import {
  loadAdmissionDataFromPostgres,
  loadPersistedAdmissionDataLocal,
  seedBaselineAdmissionEvents,
} from "./admissionScheduleStore.js";
import { initPostgresSchema, isPostgresConfigured } from "./db/postgres.js";
import { adminRouter } from "./routes/admin.js";
import { authRouter } from "./routes/auth.js";
import { calendarRouter } from "./routes/calendar.js";
import { SESSION_SECRET, getCsrfToken } from "./security.js";
import {
  SlidingFixedWindowLimiter,
  buildCspHeader,
  createRateLimitMiddleware,
  verifySameOriginMiddleware,
} from "./securityHardening.js";
import {
  ROOT,
  collectionHistory,
  datasetStats,
  getUniversityDetail,
  initStore,
  loadStructured,
  parseNaturalMatchQuery,
  queryPrograms,
  queryUniversities,
  rankedRecommendations,
  serializeSchool,
  universities,
} from "./store.js";

declare module "express-session" {
  interface SessionData {
    userId?: string;
    sessionVersion?: number;
    csrfToken?: string;
    flashes?: Array<{ category: string; message: string }>;
    pending2faUserId?: string;
    pending2faNext?: string;
    pending2faAttempts?: number;
    pendingTotpSetup?: { secret: string; uri: string; account: string };
    newRecoveryCodes?: string[];
  }
}

initStore();
initCatalogStoreFromBaseline();
loadPersistedCatalogLocal();
loadPersistedAccounts();
loadPersistedAdmissionDataLocal();
seedBaselineAdmissionEvents();

function loadFirebaseAuthDomain(): string | undefined {
  try {
    const raw = fs.readFileSync(
      path.join(ROOT, "firebase-applet-config.json"),
      "utf8",
    );
    const parsed = JSON.parse(raw) as { authDomain?: string };
    return typeof parsed.authDomain === "string" ? parsed.authDomain : undefined;
  } catch {
    return undefined;
  }
}

const CSP_HEADER = buildCspHeader(loadFirebaseAuthDomain());
const apiRateLimiter = new SlidingFixedWindowLimiter({
  windowMs: 60 * 1000,
  max: 120,
  keyPrefix: "api-read",
});

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(compression());
app.set("view engine", "ejs");
app.set("views", path.join(ROOT, "views"));

app.use(express.urlencoded({ extended: false, limit: "256kb" }));
app.use("/api/admin/parse-html", express.json({ limit: "5mb" }));
app.use("/api/admin/parse-import", express.json({ limit: "2mb" }));
app.use("/api/admin/catalog", express.json({ limit: "2mb" }));
app.use(express.json({ limit: "256kb" }));

function isSecureClientRequest(req: Request): boolean {
  if (req.secure) return true;
  const fwdProto = String(req.headers["x-forwarded-proto"] || "").toLowerCase();
  if (fwdProto.includes("https")) return true;
  const origin = String(req.headers.origin || "").toLowerCase();
  if (origin.startsWith("https://")) return true;
  const referer = String(req.headers.referer || "").toLowerCase();
  if (referer.startsWith("https://")) return true;
  const host = String(req.headers.host || "")
    .toLowerCase()
    .replace(/:\d+$/, "");
  if (host && host !== "localhost" && host !== "127.0.0.1" && host !== "[::1]") {
    return true;
  }
  return false;
}

function upgradeCookieForIframe(cookieHeader: string): string {
  if (!cookieHeader.startsWith("unimatch_session=")) return cookieHeader;
  let updated = cookieHeader.replace(/;\s*SameSite=[^;]+/gi, "");
  updated += "; SameSite=None";
  if (!/;\s*Secure\b/i.test(updated)) {
    updated += "; Secure";
  }
  if (!/;\s*Partitioned\b/i.test(updated)) {
    updated += "; Partitioned";
  }
  return updated;
}

// Registered BEFORE express-session so express-session's on-headers listener
// emits Set-Cookie first, and our writeHead wrapper upgrades it to
// SameSite=None; Secure; Partitioned for HTTPS/cross-site iframe previews.
app.use((req, res, next) => {
  if (isSecureClientRequest(req)) {
    const origWriteHead = res.writeHead.bind(res);
    res.writeHead = ((...args: Parameters<typeof res.writeHead>) => {
      const existing = res.getHeader("Set-Cookie");
      if (typeof existing === "string") {
        res.setHeader("Set-Cookie", upgradeCookieForIframe(existing));
      } else if (Array.isArray(existing)) {
        res.setHeader(
          "Set-Cookie",
          existing.map((c) => upgradeCookieForIframe(String(c))),
        );
      }
      return origWriteHead(...args);
    }) as typeof res.writeHead;
  }
  next();
});

const sessionStore = new session.MemoryStore();

// Immediately destroy all active Express sessions belonging to a removed/revoked user
registerSessionRevoker((revokedUserId: string) => {
  sessionStore.all((err, sessions) => {
    if (err || !sessions) return;
    for (const [sid, raw] of Object.entries(sessions)) {
      const data = raw as session.SessionData | undefined;
      if (
        data &&
        (data.userId === revokedUserId || data.pending2faUserId === revokedUserId)
      ) {
        sessionStore.destroy(sid, () => {});
      }
    }
  });
});

app.use(
  session({
    name: "unimatch_session",
    secret: SESSION_SECRET,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    proxy: true,
    cookie: {
      httpOnly: true,
      maxAge: 8 * 60 * 60 * 1000,
      sameSite: "lax",
      secure: false,
    },
  }),
);

// Security headers (strict CSP compatible with AI Studio iframe and Firebase Auth/Firestore)
app.use((req, res, next) => {
  res.setHeader("Content-Security-Policy", CSP_HEADER);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Permissions-Policy",
    req.path === "/demo"
      ? "camera=(), microphone=(self), display-capture=(self), geolocation=()"
      : "camera=(), microphone=(), geolocation=()",
  );
  const sensitivePaths = new Set([
    "/login",
    "/login/2fa",
    "/register",
    "/forgot-password",
    "/profile",
    "/cloud-profile",
    "/admin",
    "/admin/dashboard",
    "/admin/accounts",
    "/admin/schedules",
    "/logout",
  ]);
  if (
    req.path.startsWith("/api/") ||
    req.path.startsWith("/reset-password/") ||
    sensitivePaths.has(req.path)
  ) {
    res.setHeader("Cache-Control", "no-store");
  }
  next();
});

// Verify Origin/Referer host on all state-changing requests (defense-in-depth with CSRF tokens)
app.use(verifySameOriginMiddleware);

// Static assets mounted at /static to match original templates and scripts
app.use(
  "/static/fonts",
  express.static(path.join(ROOT, "public", "static", "fonts"), {
    maxAge: "7d",
    immutable: true,
  }),
);
app.use(
  "/static/logos",
  express.static(path.join(ROOT, "public", "static", "logos"), {
    maxAge: "1d",
  }),
);
app.use(
  "/static",
  express.static(path.join(ROOT, "public", "static"), {
    etag: true,
    maxAge: 0,
  }),
);

// Load current user & template helpers
app.use((req, res, next) => {
  let currentUser = null;
  const userId = req.session.userId;
  if (userId) {
    const row = getUser(userId);
    if (
      !row ||
      !row.is_active ||
      Number(req.session.sessionVersion ?? 0) !== row.session_version
    ) {
      delete req.session.userId;
      delete req.session.sessionVersion;
    } else {
      currentUser = row;
    }
  }
  res.locals.currentUser = currentUser;
  res.locals.accountName = () => {
    if (!currentUser) return "";
    try {
      return getProfile(currentUser.id).display_name;
    } catch {
      return "Student";
    }
  };
  res.locals.accountInitial = () => {
    const name = String(res.locals.accountName() || "").trim();
    const match = name.match(/[A-Za-z0-9]/);
    return match ? match[0].toUpperCase() : "G";
  };
  res.locals.csrfToken = () => getCsrfToken(req);
  next();
});

app.use(authRouter);
app.use(adminRouter);
app.use(calendarRouter);

function textQuery(req: Request, name: string): string {
  const raw = req.query[name];
  const value = typeof raw === "string" ? raw.trim() : "";
  if (value.length > 200) {
    throw new Error(`${name} must be at most 200 characters`);
  }
  return value;
}

// Page routes
app.get("/", (_req, res) => {
  res.render("landing");
});

app.get("/explore", (req, res) => {
  const isDemoEmbed = req.query.embed === "demo";
  const initialBootstrapJson = JSON.stringify({
    stats: datasetStats(),
    schools: queryUniversities("", "", "", "featured"),
  });
  res.render("index", {
    initialView: "",
    isDemoEmbed,
    initialBootstrapJson,
  });
});

app.get("/cloud-profile", (_req, res) => {
  res.render("cloud_profile", {
    title: "My profile",
    error: null,
    flashes: [],
  });
});

app.get("/demo", (_req, res) => {
  res.render("demo");
});

// JSON API routes (rate-limited)
app.use("/api/", createRateLimitMiddleware(apiRateLimiter));

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", universities: universities.size });
});

app.get("/api/stats", (_req, res) => {
  res.json(datasetStats());
});

app.get("/api/catalog-baseline", (_req, res) => {
  const items = listPublishedCatalogUniversities();
  res.json({ items, total: items.length });
});

app.get("/api/universities", (req, res, next) => {
  try {
    const search = textQuery(req, "search");
    const city = textQuery(req, "city");
    const sector = textQuery(req, "sector");
    const sort = textQuery(req, "sort") || "featured";
    const items = queryUniversities(search, city, sector, sort);
    res.json({ items, total: items.length });
  } catch (err) {
    next(err);
  }
});

app.get("/api/universities/:schoolId", (req, res) => {
  const schoolId = String(req.params.schoolId || "").trim();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(schoolId)) {
    return res.status(400).json({ error: "Invalid university identifier" });
  }
  const item = getUniversityDetail(schoolId);
  if (!item) {
    return res.status(404).json({ error: "University not found" });
  }
  return res.json(item);
});

app.get("/api/programs", (req, res, next) => {
  try {
    const search = textQuery(req, "search");
    const schoolId = textQuery(req, "university_id");
    const topic = textQuery(req, "topic");
    const sector = textQuery(req, "sector");
    const city = textQuery(req, "city");
    const pageRaw = typeof req.query.page === "string" ? req.query.page : "1";
    const limitRaw =
      typeof req.query.limit === "string" ? req.query.limit : "12";
    const page = Number(pageRaw);
    const limit = Number(limitRaw);
    if (!Number.isInteger(page) || !Number.isInteger(limit)) {
      throw new Error("page and limit must be integers");
    }
    if (page < 1 || page > 10000 || limit < 1 || limit > 100) {
      throw new Error("page must be 1–10000 and limit must be 1–100");
    }
    res.json(queryPrograms(search, schoolId, topic, page, limit, sector, city));
  } catch (err) {
    next(err);
  }
});

app.get("/api/compare", (req, res, next) => {
  try {
    const rawIds = textQuery(req, "ids");
    const ids = Array.from(new Set(rawIds.split(",")));
    if (ids.length < 1 || ids.length > 3 || !ids.every(Boolean)) {
      throw new Error("Select between one and three universities");
    }
    const items = [];
    for (const id of ids) {
      const detail = getUniversityDetail(id);
      if (!detail) {
        return res.status(404).json({ error: "University not found" });
      }
      items.push(detail);
    }
    return res.json({ items });
  } catch (err) {
    return next(err);
  }
});

app.get("/api/recommendation-config", (_req, res) => {
  res.json({
    default_weights: DEFAULT_WEIGHTS,
    criteria: CRITERION_LABELS,
    formula: FORMULA,
    unknown_policy: UNKNOWN_POLICY,
  });
});

app.get("/api/recommendations", (req, res, next) => {
  try {
    const program = textQuery(req, "program");
    const city = textQuery(req, "city");
    const sector = textQuery(req, "sector");
    const budgetRaw = textQuery(req, "budget");
    const budgetBasis = textQuery(req, "budget_basis");
    const rawLimit =
      typeof req.query.limit === "string" ? req.query.limit : "20";
    const limit = Number(rawLimit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new Error("limit must be an integer between 1 and 100");
    }
    const rawWeights =
      typeof req.query.weights === "string" ? req.query.weights : null;
    const weights = parseWeights(rawWeights);
    const prefs: Record<string, unknown> = { program, city, sector };
    if (budgetRaw !== "") {
      prefs.budget = Number(budgetRaw);
      if (budgetBasis) prefs.budget_basis = budgetBasis;
    }
    const result = rankedRecommendations(prefs, weights, limit);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

app.get("/api/nlp/parse-match", (req, res, next) => {
  try {
    const q = textQuery(req, "q") || textQuery(req, "query");
    res.json(parseNaturalMatchQuery(q));
  } catch (err) {
    next(err);
  }
});

app.post("/api/nlp/parse-match", (req, res, next) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const raw =
      typeof body.query === "string"
        ? body.query
        : typeof body.q === "string"
          ? body.q
          : "";
    res.json(parseNaturalMatchQuery(raw));
  } catch (err) {
    next(err);
  }
});

app.get("/api/collection/status", (_req, res) => {
  res.json(collectionHistory());
});

// Error handler for API validation errors (never leak internals on 500s)
app.use((err: Error, req: Request, res: Response, _next: NextFunction) => {
  if (req.path.startsWith("/api/")) {
    return res.status(400).json({ error: err.message || "Bad request" });
  }
  return res.status(500).send("Something went wrong. Please try again.");
});

const PORT = Number(process.env.PORT || 3000);

async function startServer(): Promise<void> {
  if (isPostgresConfigured()) {
    try {
      await initPostgresSchema();
      const [hydrated, catalogHydrated] = await Promise.all([
        loadAccountsFromPostgres(),
        loadCatalogFromPostgres(),
        loadAdmissionDataFromPostgres(),
      ]);
      seedBaselineAdmissionEvents();
      console.log(
        `[postgres] Connected to Neon PostgreSQL; schema verified (${hydrated.usersLoaded} account(s), ${hydrated.preferencesLoaded} preference record(s), ${catalogHydrated.universitiesLoaded} catalog override(s), ${catalogHydrated.runsLoaded} audit run(s) loaded).`,
      );
    } catch (err) {
      console.error(
        "[postgres] Failed to initialize Neon PostgreSQL on startup:",
        err instanceof Error ? err.message : err,
      );
    }
  } else {
    console.warn(
      "[postgres] DATABASE_URL is not set; using local account fallback store until DATABASE_URL is configured.",
    );
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`UniMatch PH server running at http://0.0.0.0:${PORT}`);
  });
}

void startServer();
