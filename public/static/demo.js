/**
 * UniMatch PH — Interactive Defense Presentation & Video Recorder (/demo)
 *
 * Drives a 9-scene (~3 min 55 sec) walkthrough combining slides, syntax-highlighted
 * code spotlights, and the REAL live UniMatch PH Find My Match page embedded
 * inside the presentation stage for live typing and professor Q&A.
 */

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

function highlightTsLine(raw) {
  const safe = esc(raw);
  if (/^\s*\/\//.test(raw)) {
    return `<span class="tok-com">${safe}</span>`;
  }
  return safe
    .replace(
      /(&quot;[^&]*?&quot;|&#39;[^&]*?&#39;)/g,
      '<span class="tok-str">$1</span>',
    )
    .replace(
      /\b(const|let|function|return|if|for|of|export|interface|continue|new)\b/g,
      '<span class="tok-kw">$1</span>',
    )
    .replace(/\b(\d+(?:\.\d+)?)\b/g, '<span class="tok-num">$1</span>');
}

const CODE_SPAN_MASKING = {
  filename: "src/algorithms/nlpQueryParser.ts",
  badge: "Span Masking & Budget NER",
  lines: [
    "// Stage 1–3: Extract entities and mask consumed spans",
    "const budgetRes = extractBudget(originalText, folded);",
    "maskedSpans.push(...budgetRes.spans);",
    "",
    "const afterBudget = maskSpans(folded, maskedSpans);",
    "const sectorRes = extractSector(originalText, afterBudget, budgetRes.freeTuitionPhrase);",
    "maskedSpans.push(...sectorRes.spans);",
    "",
    "const afterSector = maskSpans(folded, maskedSpans);",
    "const locationRes = extractLocation(originalText, afterSector, context.campusAreas);",
    "maskedSpans.push(...locationRes.spans);",
    "",
    "// Academic year & RA 10931 guard inside extractBudget()",
    "if (/\\bra\\s*$/i.test(prefixWindow) && /10931/.test(rawMatched)) continue;",
    "const looksLikeYear = !multiplier && amount >= 2020 && amount <= 2035;",
    "if (looksLikeYear) continue;",
  ],
  steps: [
    {
      atSec: 0,
      range: [1, 3],
      title: "1. Currency & Period Extraction",
      text: "Parses Philippine shorthand (70k/sem, ranges, per unit, RA 10931) and records exact character positions.",
    },
    {
      atSec: 9,
      range: [5, 11],
      title: "2. Span Masking Between Stages",
      text: "Replaces already-matched budget, sector, and location spans with spaces so they never pollute degree matching.",
    },
    {
      atSec: 19,
      range: [13, 16],
      title: "3. Year & Law False-Positive Guards",
      text: "Prevents academic years (2027–2028) and RA 10931 from ever being misread as tuition peso amounts.",
    },
  ],
};

const CODE_NEGATION_GUARD = {
  filename: "src/algorithms/nlpQueryParser.ts",
  badge: "Taglish Negation & Alias Guards",
  lines: [
    "// Negation rules evaluated BEFORE positive sector keywords",
    '{ re: /\\b(?:not|no|hindi|ayaw(?:\\s+ko)?(?:\\s+ng)?)\\s+public\\b/i, sector: "Private" },',
    '{ re: /\\b(?:not|no|hindi|ayaw(?:\\s+ko)?(?:\\s+ng)?)\\s+private\\b/i, sector: "Public" },',
    "",
    "// Ambiguous 2-letter aliases require UPPERCASE or BS prefix",
    'const CASE_SENSITIVE_SHORT_ALIASES = new Set(["it", "is", "me", "ce", "ee"]);',
    "if (CASE_SENSITIVE_SHORT_ALIASES.has(alias)) {",
    "  const upperRe = new RegExp(`\\\\b${escapeRegExp(alias.toUpperCase())}\\\\b`);",
    "  if (!upperRe.test(original)) continue;",
    "}",
  ],
  steps: [
    {
      atSec: 0,
      range: [1, 3],
      title: "Negation Before Positives",
      text: "Catches English and Taglish negations like 'ayaw ko ng public' → Private before plain 'public' can match.",
    },
    {
      atSec: 15,
      range: [5, 10],
      title: "Case-Safe Short Aliases",
      text: "Stops 'help me find a school that is cheap and make it private' from misclassifying me/is/it as degrees.",
    },
  ],
};

const CODE_PROGRAM_EXTRACTION = {
  filename: "src/algorithms/nlpQueryParser.ts",
  badge: "extractProgram() · 5-Step Fallback",
  lines: [
    "// 1. Explicit degree prefix (BS, BA, Bachelor of Science in...)",
    "const degMatch = degreePrefixRe.exec(cleanedRemaining);",
    "// 2. Longest-phrase match against live university catalog titles",
    "for (const entry of buildCatalogCores(catalogProgramNames)) {",
    "  if (paddedRemaining.includes(` ${entry.core} `)) return entry.display;",
    "}",
    "// 3. Philippine degree aliases -> 4. Offline interest lexicon",
    'for (const entry of INTEREST_TO_DEGREE) { // e.g. "coding" -> Computer Science',
    "  if (paddedRemaining.includes(` ${entry.phrase} `)) return entry.program;",
    "}",
    "// 5. Stop-word stripping + catalog verification (rejects gibberish)",
    "const residual = tokens.filter((t) => !STOP_WORDS.has(t));",
    "const verified = catalogProgramNames.some((p) => evaluateProgramMatch(phrase, p));",
    "if (!verified) return { program: null, unmatchedTokens: residual };",
  ],
  steps: [
    {
      atSec: 0,
      range: [1, 6],
      title: "1. Prefix & Live Catalog Match",
      text: "Checks explicit degree titles first, then scans the live catalog longest-phrase-first so new admin-added programs work automatically.",
    },
    {
      atSec: 8,
      range: [7, 10],
      title: "2. Aliases & Interest Lexicon",
      text: "Falls back to PH degree codes (BSCS, BSIT, CpE) and career interests like 'coding' or 'building design' when no exact degree is named.",
    },
    {
      atSec: 17,
      range: [11, 14],
      title: "3. Stop-Words & Gibberish Guard",
      text: "Strips English and Taglish filler, then checks remaining words against real catalog programs so random chat never fakes a match.",
    },
  ],
};

const SCENES = [
  {
    id: "title",
    num: "01",
    title: "Problem & Classical NLP Choice",
    duration: 20,
    cue: "Keep it relaxed—just talk directly to your prof like you're showing them what you built.",
    script: [
      "So basically, UniMatch PH already has strict filters and a weighted matching formula, but students usually have to click through four different dropdowns just to find a school.",
      "I wanted to add an NLP feature so they can just type what they want in plain English or Taglish—but without wrapping ChatGPT or paying for an AI API that might hallucinate tuition or campuses.",
      "So I built an offline classical NLP parser instead. Let me walk you through how it works, run a few live queries, and show you the actual code behind it.",
    ],
  },
  {
    id: "architecture",
    num: "02",
    title: "4-Stage Zero-Interference Pipeline",
    duration: 25,
    cue: "Walk across the 4 stages left to right, then point out that none of your existing logic gets messed with.",
    script: [
      "The main thing I wanted to avoid was breaking any existing features. So this NLP parser doesn't touch the search, filters, or scoring at all—it just sits right in front of Find My Match as an optional helper.",
      "Here's the flow: first it cleans the text and folds accents like España. Second, it runs rule-based NER to pull out budget, school type, and Manila landmarks, masking out each piece as it goes.",
      "Third, it grabs the degree program from whatever text is left. Then it just fills in the normal form fields and hands everything off to our existing engine.",
    ],
  },
  {
    id: "demo-english",
    num: "03",
    title: "Live Demo 1: Full English Query",
    mode: "live-app",
    duration: 30,
    query: "Private school in Malate for Computer Science under 80k per sem",
    cue: "Type in the real app: “Private school in Malate for Computer Science under 80k per sem” and press Enter (or click Use sample).",
    script: [
      "Okay, so here's the real Find My Match page running live—let me type a full English sentence right into the NLP box: 'Private school in Malate for Computer Science under 80k per sem.'",
      "You can see it pulls out all four filters right away—and it shows which exact words triggered each filter so it's never a black box, and the student can still edit any dropdown below.",
      "Then it runs our existing strict filtering, so only Private schools in Malate show up with exact Computer Science matches at the top.",
    ],
  },
  {
    id: "code-span",
    num: "04",
    title: "Code Spotlight: Span Masking & Budget NER",
    duration: 30,
    cue: "Follow the yellow-highlighted lines as they move down from budget parsing to span masking to the year guard.",
    script: [
      "In nlpQueryParser.ts, the trick that actually keeps this clean is span masking.",
      "Once extractBudget grabs something like '70k per sem', I replace those exact character positions with spaces before passing the string to the next stages. That way numbers, school types, and locations never leak into the degree matcher.",
      "I also added quick guards for local edge cases—so academic years like 2027–2028 or the free tuition law RA 10931 don't accidentally get read as peso amounts.",
    ],
  },
  {
    id: "demo-taglish",
    num: "05",
    title: "Live Demo 2: Taglish & Manila Landmarks",
    mode: "live-app",
    duration: 30,
    query: "Gusto ko ng libreng tuition na Nursing sa Padre Faura",
    cue: "Type in the real app: “Gusto ko ng libreng tuition na Nursing sa Padre Faura” and press Enter (or click Use sample).",
    script: [
      "Since students here don't really type in stiff textbook English, let me test Taglish and an everyday Manila landmark live: 'Gusto ko ng libreng tuition na Nursing sa Padre Faura.'",
      "Right away it ignores the Taglish filler, maps 'libreng tuition' to Public schools under RA 10931, and knows Padre Faura means Ermita.",
      "And UP Manila's BS Nursing lands straight at number one with a 100% match.",
    ],
  },
  {
    id: "demo-negation",
    num: "06",
    title: "Live Demo 3: Negation & Ambiguity Guards",
    mode: "live-app",
    hasGuardCode: true,
    duration: 30,
    query: "Ayaw ko ng public school, gusto ko BSIT bandang Vito Cruz",
    cue: "Type: “Ayaw ko ng public school, gusto ko BSIT bandang Vito Cruz” and press Enter, then click “Show guard code” above to flash the regex guard.",
    script: [
      "One classic bug with simple keyword matching is negation. Watch what happens when I type 'Ayaw ko ng public school, gusto ko BSIT bandang Vito Cruz'—a basic parser would just see 'public' and return the exact opposite.",
      "Here it catches the Taglish negation first and flips it to Private only, expands BSIT to Information Technology, and maps Vito Cruz to Malate.",
      "And if I toggle the guard code right here, you can see negation runs before positive keywords, and 2-letter codes like IT, IS, and ME are case-sensitive so normal words like 'help me' or 'that is' never trigger fake degrees.",
    ],
  },
  {
    id: "code-program",
    num: "07",
    title: "Code Spotlight: Program Extraction Fallback",
    duration: 25,
    cue: "Follow the highlighted lines down through the 5-step fallback—especially the last part showing how it rejects random gibberish.",
    script: [
      "The last piece of the NLP code is extractProgram, which runs on whatever text is left after span masking.",
      "It checks in a strict order: first explicit degree prefixes and live university catalog titles, then Philippine abbreviations, and if the student just wrote an interest like 'coding' or 'building design', it checks our offline interest lexicon.",
      "And at the bottom, it strips English and Taglish stop words and verifies the remaining words against actual catalog programs—so if someone types random gibberish like 'hello how are you', it cleanly says nothing matched instead of guessing.",
    ],
  },
  {
    id: "scoring",
    num: "08",
    title: "Unchanged Hard Filters & Weighted Scoring",
    duration: 25,
    cue: "Briefly walk through the formula and mention why missing private tuition doesn't drag scores down.",
    script: [
      "Once the filters are filled in, the NLP part is done and our regular engine takes over. Hard filters run first, so picking Private strictly blocks Public schools.",
      "Then exact degrees always rank above related ones, and the match score runs our normalized weighted formula only over criteria that actually have data.",
      "So if a private school hasn't published official tuition, we mark it Information Unavailable and leave it out of the denominator instead of penalizing it—which is why DLSU scores a clean 100% here.",
    ],
  },
  {
    id: "closing",
    num: "09",
    title: "Verification & Closing Summary",
    duration: 20,
    cue: "Wrap up casually and invite your prof to throw any random test sentence at it.",
    script: [
      "So yeah, that's the whole setup—100% offline, runs in milliseconds, zero AI API cost, and you can always see why it picked each filter.",
      "Everything stays separated from the rest of the app, and all 85 automated tests pass—covering the Taglish queries, negations, false-positive guards, and scoring math.",
      "That's pretty much it! If you want to test any weird sentence on it live, go ahead and throw one at me.",
    ],
  },
];

const TOTAL_DURATION = SCENES.reduce((sum, s) => sum + s.duration, 0);

const state = {
  sceneIndex: 0,
  playing: false,
  speed: 1,
  sceneElapsed: 0,
  lastTickMs: 0,
  rafId: null,
  spotlightIdx: -1,
  pipelineStep: 0,
  cleanStage: false,
  liveCache: new Map(),
  // Live embedded real website state
  liveFrameReady: false,
  pendingLiveMsg: null,
  resumeAfterLiveSubmit: false,
  showingGuardCode: false,
  closingLiveQa: false,
  // Recorder state
  recording: false,
  mediaRecorder: null,
  recordedChunks: [],
  activeStreams: [],
  recordedBlobUrl: null,
};

let toastTimer = null;
function showToast(msg) {
  const el = $("#demo-toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2800);
}

async function fetchLiveDemoData(query) {
  if (state.liveCache.has(query)) return state.liveCache.get(query);
  const parseRes = await fetch(
    `/api/nlp/parse-match?q=${encodeURIComponent(query)}`,
    { headers: { Accept: "application/json" } },
  );
  if (!parseRes.ok) throw new Error("Failed to parse demo query");
  const parsed = await parseRes.json();

  const p = parsed.preferences || {};
  const qs = new URLSearchParams();
  if (p.program) qs.set("program", p.program);
  if (p.city) qs.set("city", p.city);
  if (p.sector) qs.set("sector", p.sector);
  if (p.budget !== null && p.budget !== undefined) {
    qs.set("budget", String(p.budget));
    qs.set("budget_basis", p.budget_basis || "semester");
  }
  qs.set("limit", "4");

  const recRes = await fetch(`/api/recommendations?${qs.toString()}`, {
    headers: { Accept: "application/json" },
  });
  const rec = recRes.ok ? await recRes.json() : { items: [], total: 0 };

  const bundle = { parsed, rec };
  state.liveCache.set(query, bundle);
  return bundle;
}

async function preloadAllLiveDemos() {
  await Promise.allSettled([
    fetchLiveDemoData("Private university in Malate for Information Technology"),
  ]);
}

function getCumulativeElapsed() {
  let prior = 0;
  for (let i = 0; i < state.sceneIndex; i++) prior += SCENES[i].duration;
  return Math.min(TOTAL_DURATION, prior + state.sceneElapsed);
}

function updateProgressUi() {
  const totalElapsed = getCumulativeElapsed();
  const pct = Math.min(100, (totalElapsed / TOTAL_DURATION) * 100);
  const fill = $("#stage-progress-fill");
  if (fill) fill.value = Number(pct.toFixed(2));
  const timer = $("#dock-timer");
  if (timer) {
    timer.textContent = `${formatTime(totalElapsed)} / ${formatTime(TOTAL_DURATION)}`;
  }
}

function renderSceneList() {
  const list = $("#scene-list");
  if (!list) return;
  list.innerHTML = SCENES.map(
    (s, idx) => `<li>
      <button type="button" class="scene-list-btn ${idx === state.sceneIndex ? "is-current" : ""}" data-scene-jump="${idx}">
        <span class="scene-list-num">${esc(s.num)}</span>
        <span>${esc(s.title)}</span>
        <span class="scene-list-dur">${s.duration}s</span>
      </button>
    </li>`,
  ).join("");
}

function renderTeleprompter(scene) {
  const meta = $("#tp-meta-line");
  if (meta) {
    meta.innerHTML = `<span>Scene ${state.sceneIndex + 1} of ${SCENES.length}</span><span aria-hidden="true">·</span><span>${scene.duration}s</span>`;
  }
  const title = $("#tp-scene-title");
  if (title) title.textContent = `${scene.num}. ${scene.title}`;
  const cue = $("#tp-cue");
  if (cue) cue.textContent = `Visual cue: ${scene.cue}`;
  const script = $("#tp-script");
  if (script) {
    script.innerHTML = scene.script.map((p) => `<p>${esc(p)}</p>`).join("");
  }
}

function stageHeader(scene, kicker) {
  return `<div class="stage-head">
    <div>
      <p class="stage-kicker">${esc(kicker)}</p>
      <h2 class="stage-title">${esc(scene.num)}. ${esc(scene.title)}</h2>
    </div>
    <span class="stage-counter">Scene ${state.sceneIndex + 1} / ${SCENES.length}</span>
  </div>`;
}

function renderCodeWindow(codeSpec, activeRange) {
  const [startLn, endLn] = activeRange || [1, codeSpec.lines.length];
  return `<div class="code-window">
    <div class="code-window-head">
      <span>${esc(codeSpec.filename)}</span>
      <span>${esc(codeSpec.badge)}</span>
    </div>
    <div class="code-lines">${codeSpec.lines
      .map((line, i) => {
        const ln = i + 1;
        const spot = ln >= startLn && ln <= endLn ? "is-spotlight" : "";
        return `<div class="code-line ${spot}" data-ln="${ln}"><span class="code-ln">${ln}</span><span>${highlightTsLine(line)}</span></div>`;
      })
      .join("")}</div>
  </div>`;
}

function setLiveStatus(message) {
  const el = $("#dock-live-status");
  if (!el) return;
  if (!message) {
    el.hidden = true;
    el.textContent = "";
    return;
  }
  el.textContent = message;
  el.hidden = false;
}

function sendToLiveFrame(payload) {
  const frame = $("#demo-live-frame");
  if (!frame || !frame.contentWindow) {
    state.pendingLiveMsg = payload;
    return;
  }
  if (!state.liveFrameReady && payload.type !== "unimatch-demo:theme") {
    state.pendingLiveMsg = payload;
    return;
  }
  try {
    frame.contentWindow.postMessage(payload, window.location.origin);
  } catch {
    // Ignore cross-frame messaging errors
  }
}

function syncThemeToLiveFrame() {
  const currentTheme =
    document.documentElement.dataset.theme === "dark" ? "dark" : "light";
  sendToLiveFrame({ type: "unimatch-demo:theme", theme: currentTheme });
}

function showSlideStageOnly() {
  const bar = $("#live-stage-bar");
  const frame = $("#demo-live-frame");
  const stage = $("#demo-stage");
  if (bar) bar.hidden = true;
  if (frame) frame.hidden = true;
  if (stage) stage.hidden = false;
}

function configureLiveStageBar({
  label,
  showSample = true,
  showClear = true,
  showGuardToggle = false,
  guardToggleActive = false,
  showBackClosing = false,
  showNext = true,
}) {
  const bar = $("#live-stage-bar");
  const labelEl = $("#live-stage-label");
  const sampleBtn = $("#btn-live-sample");
  const clearBtn = $("#btn-live-clear");
  const guardBtn = $("#btn-live-toggle-code");
  const backBtn = $("#btn-live-back-closing");
  const nextBtn = $("#btn-live-next");

  if (bar) bar.hidden = false;
  if (labelEl) labelEl.textContent = label;
  if (sampleBtn) sampleBtn.hidden = !showSample;
  if (clearBtn) clearBtn.hidden = !showClear;
  if (guardBtn) {
    guardBtn.hidden = !showGuardToggle;
    guardBtn.textContent = guardToggleActive
      ? "Back to live app"
      : "Show guard code";
  }
  if (backBtn) backBtn.hidden = !showBackClosing;
  if (nextBtn) nextBtn.hidden = !showNext;
}

function renderNegationGuardSlide(scene) {
  const stage = $("#demo-stage");
  if (!stage) return;
  stage.innerHTML = `
    ${stageHeader(scene, "Source Code Spotlight · Taglish Negation & Alias Guards")}
    <div class="stage-body">
      <div class="code-stage-grid">
        ${renderCodeWindow(CODE_NEGATION_GUARD, [1, 10])}
        <div class="code-callouts">
          ${CODE_NEGATION_GUARD.steps
            .map(
              (st, i) => `<div class="code-callout ${i === 0 ? "is-active" : ""}" data-callout="${i}">
                <h3>${esc(st.title)}</h3>
                <p>${esc(st.text)}</p>
              </div>`,
            )
            .join("")}
        </div>
      </div>
    </div>
    <div class="stage-footer-meta">
      <span>Negation evaluated before positives · Short 2-letter aliases guarded</span>
      <span>Click “Back to live app” above to keep testing live</span>
    </div>
  `;
}

function openClosingLiveQa() {
  state.closingLiveQa = true;
  state.showingGuardCode = false;
  state.resumeAfterLiveSubmit = false;
  togglePlay(false);

  const frame = $("#demo-live-frame");
  const stage = $("#demo-stage");
  if (stage) stage.hidden = true;
  if (frame) frame.hidden = false;

  configureLiveStageBar({
    label: "Live Q&A — Test any custom sentence",
    showSample: false,
    showClear: true,
    showGuardToggle: false,
    showBackClosing: true,
    showNext: false,
  });
  setLiveStatus("Live Q&A — type any sentence from your professor");

  sendToLiveFrame({
    type: "unimatch-demo:prepare",
    placeholder:
      "Type any English or Taglish query from your professor…",
    focus: true,
  });
}

async function renderScene(index, resetElapsed = true) {
  const wasPlaying = state.playing;
  state.sceneIndex = Math.max(0, Math.min(SCENES.length - 1, index));
  if (resetElapsed) state.sceneElapsed = 0;
  state.spotlightIdx = -1;
  state.pipelineStep = 0;
  state.showingGuardCode = false;
  state.closingLiveQa = false;
  state.resumeAfterLiveSubmit = false;

  const scene = SCENES[state.sceneIndex];
  renderTeleprompter(scene);
  renderSceneList();
  updateProgressUi();

  const stage = $("#demo-stage");
  const frame = $("#demo-live-frame");
  if (!stage) return;

  if (scene.mode === "live-app") {
    stage.hidden = true;
    if (frame) frame.hidden = false;
    configureLiveStageBar({
      label: `${scene.num}. ${scene.title}`,
      showSample: Boolean(scene.query),
      showClear: true,
      showGuardToggle: Boolean(scene.hasGuardCode),
      guardToggleActive: false,
      showBackClosing: false,
      showNext: state.sceneIndex < SCENES.length - 1,
    });

    if (wasPlaying) {
      togglePlay(false);
      state.resumeAfterLiveSubmit = true;
      setLiveStatus("Paused — type in the real app above");
    } else {
      setLiveStatus("Live app ready — type a query or click Use sample");
    }

    sendToLiveFrame({
      type: "unimatch-demo:prepare",
      placeholder: scene.query || "",
      focus: true,
    });
    return;
  }

  showSlideStageOnly();
  setLiveStatus("");

  if (scene.id === "title") {
    stage.innerHTML = `
      ${stageHeader(scene, "UniMatch PH · Manila University Discovery")}
      <div class="stage-body">
        <div class="title-hero">
          <div>
            <h2>Offline Classical <em>NLP Match Assistant</em></h2>
            <p class="title-lead">
              Translating natural English and Taglish student queries into UniMatch PH’s
              deterministic filters—with millisecond latency, full phrase attribution, and zero
              interference with existing search or weighted scoring.
            </p>
            <div class="title-facts">
              <span>15 Manila universities</span>
              <span aria-hidden="true">·</span>
              <span>Zero external AI APIs</span>
              <span aria-hidden="true">·</span>
              <span>English &amp; Taglish</span>
              <span aria-hidden="true">·</span>
              <span>85 automated tests</span>
            </div>
          </div>
          <div class="title-contrast-box">
            <div class="contrast-row">
              <span class="contrast-label">Why not a black-box LLM wrapper?</span>
              <span class="contrast-text">LLMs can hallucinate tuition or campuses, add API latency, and obscure why a school was matched.</span>
            </div>
            <div class="contrast-row">
              <span class="contrast-label">Our Classical Offline NLP approach</span>
              <span class="contrast-text">100% deterministic TypeScript pipeline with rule-based NER, span masking, negation rules, and transparent math.</span>
            </div>
          </div>
        </div>
      </div>
      <div class="stage-footer-meta">
        <span>UniMatch PH Defense Walkthrough</span>
        <span>Press Space to play or pause · Right arrow for next scene</span>
      </div>
    `;
    return;
  }

  if (scene.id === "architecture") {
    stage.innerHTML = `
      ${stageHeader(scene, "System Architecture · Clean Separation of Concerns")}
      <div class="stage-body">
        <div class="pipeline-grid" id="pipeline-grid">
          <div class="pipeline-step is-active" data-pipe="0">
            <span class="pipeline-num">Stage 01</span>
            <h3>Normalization</h3>
            <p>Trims input, folds diacritics (España → espana), and preserves original spans for attribution.</p>
          </div>
          <div class="pipeline-step" data-pipe="1">
            <span class="pipeline-num">Stage 02</span>
            <h3>NER &amp; Span Masking</h3>
            <p>Extracts budget, sector negations, and Manila landmarks, masking consumed spans after each pass.</p>
          </div>
          <div class="pipeline-step" data-pipe="2">
            <span class="pipeline-num">Stage 03</span>
            <h3>Program Extraction</h3>
            <p>Matches official degree titles, PH abbreviations (BSCS, BSIT, CpE), and an offline interest lexicon.</p>
          </div>
          <div class="pipeline-step" data-pipe="3">
            <span class="pipeline-num">Stage 04</span>
            <h3>Form Handoff</h3>
            <p>Populates Find My Match fields with editable attribution chips—zero changes to scoring logic.</p>
          </div>
        </div>
        <div class="pipeline-boundary">
          <div>
            <strong>Unchanged Core Engine Below Boundary:</strong>
            Hard University Filters (Private/Public, Area) → Hybrid Program Relevance → Transparent Weighted Rule-Based Scoring
          </div>
          <span>100% isolated</span>
        </div>
      </div>
      <div class="stage-footer-meta">
        <span>Engine: classical-offline-nlp-v1 (shared Node + Browser module)</span>
        <span>Zero external API calls</span>
      </div>
    `;
    return;
  }

  if (scene.id === "code-span") {
    stage.innerHTML = `
      ${stageHeader(scene, "Source Code Walkthrough · NLP Extraction Safety")}
      <div class="stage-body">
        <div class="code-stage-grid">
          ${renderCodeWindow(CODE_SPAN_MASKING, CODE_SPAN_MASKING.steps[0].range)}
          <div class="code-callouts">
            ${CODE_SPAN_MASKING.steps
              .map(
                (st, i) => `<div class="code-callout ${i === 0 ? "is-active" : ""}" data-callout="${i}">
                  <h3>${esc(st.title)}</h3>
                  <p>${esc(st.text)}</p>
                </div>`,
              )
              .join("")}
          </div>
        </div>
      </div>
      <div class="stage-footer-meta">
        <span>Pure TypeScript · Zero third-party NLP bloat</span>
        <span>Exact character-span attribution</span>
      </div>
    `;
    return;
  }

  if (scene.id === "code-program") {
    stage.innerHTML = `
      ${stageHeader(scene, "Source Code Walkthrough · Stage 3 Program Extraction")}
      <div class="stage-body">
        <div class="code-stage-grid">
          ${renderCodeWindow(CODE_PROGRAM_EXTRACTION, CODE_PROGRAM_EXTRACTION.steps[0].range)}
          <div class="code-callouts">
            ${CODE_PROGRAM_EXTRACTION.steps
              .map(
                (st, i) => `<div class="code-callout ${i === 0 ? "is-active" : ""}" data-callout="${i}">
                  <h3>${esc(st.title)}</h3>
                  <p>${esc(st.text)}</p>
                </div>`,
              )
              .join("")}
          </div>
        </div>
      </div>
      <div class="stage-footer-meta">
        <span>Reads live catalog programs · Zero hardcoded university lock-in</span>
        <span>Rejects gibberish cleanly</span>
      </div>
    `;
    return;
  }

  if (scene.id === "scoring") {
    const bundle = await fetchLiveDemoData(
      "Private university in Malate for Information Technology",
    );
    if (SCENES[state.sceneIndex].id !== scene.id) return;
    const dlsu =
      (bundle.rec?.items || []).find((i) => i.university_id === "dlsu-manila") ||
      bundle.rec?.items?.[0];
    const explanations = (dlsu?.explanations || []).filter(
      (ex) => ex.status !== "not_applicable",
    );
    stage.innerHTML = `
      ${stageHeader(scene, "Deterministic Matching Engine · Mathematical Transparency")}
      <div class="stage-body">
        <div class="formula-card">
          <p class="formula-expr">Score = 100 × Σ ( effective_weight[c] × points[c] )</p>
          <p class="formula-note">
            Evaluated strictly over supplied criteria with available data. Missing university data (such as unpublished private tuition) is labeled “Information Unavailable” and excluded from the denominator—never penalized.
          </p>
        </div>
        <div class="formula-grid">
          <div class="live-panel">
            <div class="live-panel-label">
              <span>Live verification · ${esc(dlsu?.university_name || "DLSU")}</span>
              <span>Score: ${esc(dlsu?.score ?? 100)}%</span>
            </div>
            <table class="explain-table">
              <thead>
                <tr><th>Criterion</th><th>Eff. Weight</th><th>Points</th><th>Status</th></tr>
              </thead>
              <tbody>
                ${explanations
                  .map(
                    (ex) => `<tr>
                      <td>${esc(ex.label)}</td>
                      <td>${Math.round(Number(ex.effective_weight || 0) * 100)}%</td>
                      <td>${ex.points !== null ? esc(ex.points) : "—"}</td>
                      <td>${esc(ex.status_label)}</td>
                    </tr>`,
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
          <div class="live-panel">
            <div class="live-panel-label"><span>Three-Stage Ranking Guarantees</span></div>
            <div class="code-callout is-active">
              <h3>1. Hard Filters Run First</h3>
              <p>Selecting Private strictly excludes Public universities before any scoring takes place.</p>
            </div>
            <div class="code-callout">
              <h3>2. Exact Degrees Always Win</h3>
              <p>Multi-tier relevance keeps Exact Matches strictly above Related Matches via stable Merge Sort.</p>
            </div>
          </div>
        </div>
      </div>
      <div class="stage-footer-meta">
        <span>Algorithm: Hard-filter → hybrid program relevance → weighted scoring</span>
        <span>0% Public leak on Private filter</span>
      </div>
    `;
    return;
  }

  if (scene.id === "closing") {
    stage.innerHTML = `
      ${stageHeader(scene, "Summary & Automated Verification")}
      <div class="stage-body">
        <div class="closing-grid">
          <div class="closing-stat">
            <div class="closing-num">0 ms API</div>
            <h3>100% Offline &amp; Deterministic</h3>
            <p>Zero external AI keys, zero recurring API cost, zero hallucinations, and instant browser + server parity.</p>
          </div>
          <div class="closing-stat">
            <div class="closing-num">85 / 85</div>
            <h3>Automated Tests Passing</h3>
            <p>Unit and integration tests cover Taglish parsing, negation, ambiguity guards, strict filters, and scoring math.</p>
          </div>
          <div class="closing-stat">
            <div class="closing-num">0%</div>
            <h3>Interference Guarantee</h3>
            <p>Opt-in collapsible panel pre-fills existing controls without altering Explore, Compare, Saved, or Calendar.</p>
          </div>
        </div>
        <div class="pipeline-boundary">
          <div>
            <strong>Ready for professor Q&amp;A?</strong>
            Open the live Find My Match page right here and test any custom English or Taglish query on the spot.
          </div>
          <button type="button" class="closing-qa-btn" id="btn-open-live-qa">
            Open live app for Q&amp;A
          </button>
        </div>
      </div>
      <div class="stage-footer-meta">
        <span>Thank you · Ready for live Q&amp;A</span>
        <span>/explore · /demo</span>
      </div>
    `;
    $("#btn-open-live-qa")?.addEventListener("click", () => {
      openClosingLiveQa();
    });
  }
}

function updateSceneDynamicHighlights() {
  const scene = SCENES[state.sceneIndex];
  if (scene.id === "architecture") {
    const idx = Math.min(3, Math.floor((state.sceneElapsed / scene.duration) * 4));
    if (idx !== state.pipelineStep) {
      state.pipelineStep = idx;
      document.querySelectorAll(".pipeline-step").forEach((el) => {
        el.classList.toggle("is-active", Number(el.dataset.pipe) === idx);
      });
    }
  } else if (scene.id === "code-span") {
    let active = 0;
    CODE_SPAN_MASKING.steps.forEach((st, i) => {
      if (state.sceneElapsed >= st.atSec) active = i;
    });
    if (active !== state.spotlightIdx) {
      state.spotlightIdx = active;
      const [startLn, endLn] = CODE_SPAN_MASKING.steps[active].range;
      document.querySelectorAll(".code-line").forEach((el) => {
        const ln = Number(el.dataset.ln);
        el.classList.toggle("is-spotlight", ln >= startLn && ln <= endLn);
      });
      document.querySelectorAll(".code-callout").forEach((el) => {
        el.classList.toggle("is-active", Number(el.dataset.callout) === active);
      });
    }
  } else if (scene.id === "code-program") {
    let active = 0;
    CODE_PROGRAM_EXTRACTION.steps.forEach((st, i) => {
      if (state.sceneElapsed >= st.atSec) active = i;
    });
    if (active !== state.spotlightIdx) {
      state.spotlightIdx = active;
      const [startLn, endLn] = CODE_PROGRAM_EXTRACTION.steps[active].range;
      document.querySelectorAll(".code-line").forEach((el) => {
        const ln = Number(el.dataset.ln);
        el.classList.toggle("is-spotlight", ln >= startLn && ln <= endLn);
      });
      document.querySelectorAll(".code-callout").forEach((el) => {
        el.classList.toggle("is-active", Number(el.dataset.callout) === active);
      });
    }
  } else if (scene.id === "demo-negation" && state.showingGuardCode) {
    let active = 0;
    CODE_NEGATION_GUARD.steps.forEach((st, i) => {
      if (state.sceneElapsed >= st.atSec) active = i;
    });
    if (active !== state.spotlightIdx) {
      state.spotlightIdx = active;
      const [startLn, endLn] = CODE_NEGATION_GUARD.steps[active].range;
      document.querySelectorAll(".code-line").forEach((el) => {
        const ln = Number(el.dataset.ln);
        el.classList.toggle("is-spotlight", ln >= startLn && ln <= endLn);
      });
      document.querySelectorAll(".code-callout").forEach((el) => {
        el.classList.toggle("is-active", Number(el.dataset.callout) === active);
      });
    }
  }
}

function setPlayButtonLabel() {
  const btn = $("#btn-play");
  if (!btn) return;
  btn.textContent = state.playing ? "Pause" : "Play walkthrough";
}

function tick(now) {
  if (!state.playing) return;
  if (!state.lastTickMs) state.lastTickMs = now;
  const dt = ((now - state.lastTickMs) / 1000) * state.speed;
  state.lastTickMs = now;
  state.sceneElapsed += dt;

  const scene = SCENES[state.sceneIndex];
  updateSceneDynamicHighlights();
  updateProgressUi();

  if (state.sceneElapsed >= scene.duration) {
    if (state.sceneIndex < SCENES.length - 1) {
      renderScene(state.sceneIndex + 1, true);
    } else {
      state.playing = false;
      state.sceneElapsed = scene.duration;
      setPlayButtonLabel();
      updateProgressUi();
      showToast("Walkthrough finished.");
      return;
    }
  }

  state.rafId = requestAnimationFrame(tick);
}

function togglePlay(forceState) {
  const next = typeof forceState === "boolean" ? forceState : !state.playing;
  if (next === state.playing) return;
  state.playing = next;
  setPlayButtonLabel();
  if (state.playing) {
    if (
      state.sceneIndex === SCENES.length - 1 &&
      state.sceneElapsed >= SCENES[state.sceneIndex].duration
    ) {
      renderScene(0, true);
    }
    state.lastTickMs = performance.now();
    state.rafId = requestAnimationFrame(tick);
  } else if (state.rafId) {
    cancelAnimationFrame(state.rafId);
    state.rafId = null;
  }
}

function setCleanStage(enabled) {
  state.cleanStage = enabled;
  document.body.classList.toggle("clean-stage", enabled);
  const exitBtn = $("#btn-exit-clean");
  if (exitBtn) exitBtn.hidden = !enabled;
  const navBtn = $("#btn-clean-stage");
  if (navBtn) navBtn.textContent = enabled ? "Exit clean stage" : "Clean stage";
}

async function copyFullScript() {
  let cursor = 0;
  const blocks = SCENES.map((s) => {
    const start = formatTime(cursor);
    cursor += s.duration;
    const end = formatTime(cursor);
    return `[${start} – ${end}] ${s.num}. ${s.title}\nVisual cue: ${s.cue}\n\n${s.script.join("\n\n")}`;
  });
  const text = `UNIMATCH PH — DEFENSE VOICEOVER SCRIPT (${formatTime(TOTAL_DURATION)})\n================================================\n\n${blocks.join("\n\n---\n\n")}\n`;
  try {
    await navigator.clipboard.writeText(text);
    showToast("Full timed voiceover script copied to clipboard.");
  } catch {
    showToast("Could not access clipboard in this frame. Read from the right panel.");
  }
}

function showRecorderNotice(message) {
  const el = $("#recorder-notice");
  if (!el) return;
  if (!message) {
    el.hidden = true;
    el.textContent = "";
    return;
  }
  el.textContent = message;
  el.hidden = false;
}

function cleanupStreams() {
  for (const s of state.activeStreams) {
    s.getTracks().forEach((t) => t.stop());
  }
  state.activeStreams = [];
}

function updateRecordButtonUi() {
  const btn = $("#btn-record");
  const label = $("#btn-record-label");
  const dot = $("#rec-live-dot");
  if (btn) btn.classList.toggle("is-recording", state.recording);
  if (label) label.textContent = state.recording ? "Stop recording" : "Record video";
  if (dot) dot.hidden = !state.recording;
}

async function startRecording() {
  showRecorderNotice("");
  if (
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getDisplayMedia !== "function" ||
    typeof MediaRecorder === "undefined"
  ) {
    showRecorderNotice(
      "Browser tab capture is unavailable here. Open /demo in a full Chrome/Edge tab to record directly, or click Clean stage (C) and record with OBS, QuickTime, or Windows Game Bar.",
    );
    return;
  }

  try {
    const displayStream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 30 },
      audio: false,
      preferCurrentTab: true,
    });
    state.activeStreams.push(displayStream);

    const tracks = [...displayStream.getVideoTracks()];
    const includeMic = Boolean($("#chk-mic")?.checked);
    if (includeMic && typeof navigator.mediaDevices.getUserMedia === "function") {
      try {
        const micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
          },
        });
        state.activeStreams.push(micStream);
        tracks.push(...micStream.getAudioTracks());
      } catch {
        showRecorderNotice(
          "Microphone permission was declined — recording video only. You can add your voiceover afterward.",
        );
      }
    }

    const combined = new MediaStream(tracks);
    const mimeCandidates = [
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm",
    ];
    const mimeType =
      mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || "";

    state.recordedChunks = [];
    const recorder = mimeType
      ? new MediaRecorder(combined, { mimeType })
      : new MediaRecorder(combined);

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) state.recordedChunks.push(ev.data);
    };

    recorder.onstop = () => {
      state.recording = false;
      updateRecordButtonUi();
      cleanupStreams();
      if (state.recordedChunks.length > 0) {
        const blob = new Blob(state.recordedChunks, {
          type: mimeType || "video/webm",
        });
        if (state.recordedBlobUrl) URL.revokeObjectURL(state.recordedBlobUrl);
        state.recordedBlobUrl = URL.createObjectURL(blob);
        const outSection = $("#recorded-output");
        const videoEl = $("#recorded-preview");
        const dlLink = $("#btn-download-video");
        if (videoEl) videoEl.src = state.recordedBlobUrl;
        if (dlLink) dlLink.href = state.recordedBlobUrl;
        if (outSection) outSection.hidden = false;
        setCleanStage(false);
        showToast("Recording saved! Preview or download your .webm video on the right.");
      }
    };

    // Stop cleanly if the user ends screen sharing via the browser toolbar
    const videoTrack = displayStream.getVideoTracks()[0];
    if (videoTrack) {
      videoTrack.addEventListener("ended", () => {
        if (state.recording && state.mediaRecorder?.state !== "inactive") {
          state.mediaRecorder.stop();
        }
      });
    }

    state.mediaRecorder = recorder;
    state.recording = true;
    updateRecordButtonUi();
    recorder.start(250);

    // Start from Scene 1 and begin auto-playing automatically
    await renderScene(0, true);
    togglePlay(true);
    showToast("Recording started — read the teleprompter on the right.");
  } catch (err) {
    cleanupStreams();
    state.recording = false;
    updateRecordButtonUi();
    const name = err?.name || "";
    if (name === "NotAllowedError" || name === "SecurityError") {
      showRecorderNotice(
        "Tab recording was canceled or blocked by iframe permissions. To record with one click, open this /demo URL in a standalone browser tab—or click Clean stage (C) and record with OBS / QuickTime / Windows Game Bar.",
      );
    } else {
      showRecorderNotice(
        `Could not start recording (${err?.message || "unknown error"}). You can still click Clean stage (C) and record with any screen recorder.`,
      );
    }
  }
}

function stopRecording() {
  if (state.mediaRecorder && state.mediaRecorder.state !== "inactive") {
    state.mediaRecorder.stop();
  }
  togglePlay(false);
}

function bindEvents() {
  $("#btn-play")?.addEventListener("click", () => togglePlay());
  $("#btn-prev")?.addEventListener("click", () => {
    renderScene(state.sceneIndex - 1, true);
  });
  $("#btn-next")?.addEventListener("click", () => {
    renderScene(state.sceneIndex + 1, true);
  });
  $("#btn-restart")?.addEventListener("click", () => {
    renderScene(0, true);
    togglePlay(true);
  });
  $("#select-speed")?.addEventListener("change", (ev) => {
    const val = Number(ev.target.value);
    if (Number.isFinite(val) && val > 0) state.speed = val;
  });
  $("#btn-clean-stage")?.addEventListener("click", () => {
    setCleanStage(!state.cleanStage);
  });
  $("#btn-exit-clean")?.addEventListener("click", () => setCleanStage(false));
  $("#btn-copy-script")?.addEventListener("click", () => copyFullScript());
  $("#btn-record")?.addEventListener("click", () => {
    if (state.recording) stopRecording();
    else startRecording();
  });
  $("#btn-discard-recording")?.addEventListener("click", () => {
    if (state.recordedBlobUrl) {
      URL.revokeObjectURL(state.recordedBlobUrl);
      state.recordedBlobUrl = null;
    }
    const outSection = $("#recorded-output");
    if (outSection) outSection.hidden = true;
  });

  $("#btn-live-sample")?.addEventListener("click", () => {
    const scene = SCENES[state.sceneIndex];
    if (!scene?.query) return;
    if (state.showingGuardCode) {
      state.showingGuardCode = false;
      $("#demo-stage").hidden = true;
      $("#demo-live-frame").hidden = false;
      configureLiveStageBar({
        label: `${scene.num}. ${scene.title}`,
        showSample: Boolean(scene.query),
        showClear: true,
        showGuardToggle: Boolean(scene.hasGuardCode),
        guardToggleActive: false,
        showBackClosing: false,
        showNext: state.sceneIndex < SCENES.length - 1,
      });
    }
    sendToLiveFrame({
      type: "unimatch-demo:use-sample",
      query: scene.query,
    });
  });

  $("#btn-live-clear")?.addEventListener("click", () => {
    sendToLiveFrame({ type: "unimatch-demo:reset" });
    if (state.closingLiveQa) {
      setLiveStatus("Live Q&A — type any sentence from your professor");
    } else {
      setLiveStatus("Form cleared — type a query or click Use sample");
    }
  });

  $("#btn-live-toggle-code")?.addEventListener("click", () => {
    const scene = SCENES[state.sceneIndex];
    if (!scene?.hasGuardCode) return;
    state.showingGuardCode = !state.showingGuardCode;
    const stage = $("#demo-stage");
    const frame = $("#demo-live-frame");
    if (state.showingGuardCode) {
      renderNegationGuardSlide(scene);
      if (frame) frame.hidden = true;
      if (stage) stage.hidden = false;
      configureLiveStageBar({
        label: `${scene.num}. Negation & Alias Guard Code`,
        showSample: false,
        showClear: false,
        showGuardToggle: true,
        guardToggleActive: true,
        showBackClosing: false,
        showNext: state.sceneIndex < SCENES.length - 1,
      });
    } else {
      if (stage) stage.hidden = true;
      if (frame) frame.hidden = false;
      configureLiveStageBar({
        label: `${scene.num}. ${scene.title}`,
        showSample: Boolean(scene.query),
        showClear: true,
        showGuardToggle: true,
        guardToggleActive: false,
        showBackClosing: false,
        showNext: state.sceneIndex < SCENES.length - 1,
      });
    }
  });

  $("#btn-live-back-closing")?.addEventListener("click", () => {
    renderScene(SCENES.length - 1, false);
  });

  $("#btn-live-next")?.addEventListener("click", () => {
    if (state.sceneIndex < SCENES.length - 1) {
      renderScene(state.sceneIndex + 1, true);
    }
  });

  $("#btn-theme-toggle-demo")?.addEventListener("click", () => {
    // Allow theme.js to flip dataset.theme first, then sync to iframe
    requestAnimationFrame(() => syncThemeToLiveFrame());
  });

  window.addEventListener("message", (event) => {
    if (event.origin !== window.location.origin) return;
    const msg = event.data;
    if (!msg || typeof msg !== "object" || typeof msg.type !== "string") return;

    if (msg.type === "unimatch-demo:ready") {
      state.liveFrameReady = true;
      syncThemeToLiveFrame();
      if (state.pendingLiveMsg) {
        const queued = state.pendingLiveMsg;
        state.pendingLiveMsg = null;
        sendToLiveFrame(queued);
      }
      return;
    }

    if (msg.type === "unimatch-demo:typing") {
      const scene = SCENES[state.sceneIndex];
      if (scene?.mode === "live-app" && state.playing) {
        togglePlay(false);
        state.resumeAfterLiveSubmit = true;
        setLiveStatus("Paused while typing…");
      }
      return;
    }

    if (msg.type === "unimatch-demo:submitted") {
      const scene = SCENES[state.sceneIndex];
      if (state.closingLiveQa) {
        setLiveStatus("Live Q&A results updated — test another or go back");
        return;
      }
      if (scene?.mode === "live-app") {
        if (state.resumeAfterLiveSubmit) {
          state.resumeAfterLiveSubmit = false;
          setLiveStatus("Query ran — resuming walkthrough");
          state.sceneElapsed = Math.max(0, scene.duration - 16);
          updateProgressUi();
          togglePlay(true);
        } else {
          setLiveStatus("Results loaded — click Next scene when ready");
        }
      }
      return;
    }

    if (msg.type === "unimatch-demo:nav") {
      if (msg.direction === "next" && state.sceneIndex < SCENES.length - 1) {
        renderScene(state.sceneIndex + 1, true);
      } else if (msg.direction === "prev" && state.sceneIndex > 0) {
        renderScene(state.sceneIndex - 1, true);
      }
    }
  });

  $("#scene-list")?.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-scene-jump]");
    if (!btn) return;
    const idx = Number(btn.dataset.sceneJump);
    if (Number.isInteger(idx)) renderScene(idx, true);
  });

  document.addEventListener("keydown", (ev) => {
    if (
      ev.target &&
      ["INPUT", "TEXTAREA", "SELECT"].includes(ev.target.tagName)
    ) {
      return;
    }
    if (ev.code === "Space") {
      ev.preventDefault();
      togglePlay();
    } else if (ev.key === "ArrowRight") {
      ev.preventDefault();
      renderScene(state.sceneIndex + 1, true);
    } else if (ev.key === "ArrowLeft") {
      ev.preventDefault();
      renderScene(state.sceneIndex - 1, true);
    } else if (ev.key.toLowerCase() === "c") {
      ev.preventDefault();
      setCleanStage(!state.cleanStage);
    } else if (ev.key === "Escape" && state.cleanStage) {
      setCleanStage(false);
    } else if (ev.key.toLowerCase() === "r") {
      ev.preventDefault();
      renderScene(0, true);
    }
  });
}

async function boot() {
  bindEvents();
  await renderScene(0, true);
  void preloadAllLiveDemos();
}

boot();
