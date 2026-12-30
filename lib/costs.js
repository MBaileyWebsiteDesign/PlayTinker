/**
 * What Pip costs: a guess before each request, the real cost after it, and the daily limit.
 *
 * The guess comes from simple rules (how long the game is, how much was asked for). Pip
 * rewrites the whole game file for every change, so the length of the game matters most.
 * After MIN_SAMPLES real requests the guesses correct themselves using what really happened.
 */
const { db, londonDay, getSettings } = require('./db');
const { readPrompt } = require('./prompt-reader');

// US dollars per million tokens: [in, out]. Source: platform.claude.com pricing, 30 December 2026.
const PRICES = {
  'claude-haiku-5-5': [0.1, 0.5],
  'claude-sonnet-5-5': [2, 10],
  'claude-sonnet-5-6': [2, 10],
  'claude-opus-5-6': [4, 20],
};
const UNKNOWN_PRICE = [10, 50]; // a model not listed above: count it as expensive, never as free

const MAX_TOKENS = 12000;       // the most Pip may write in one reply
const CODE_CHARS = 2.6, TEXT_CHARS = 3.2; // rough characters per token
const MIN_SAMPLES = 20;

const priceOf = (model) => PRICES[model] || UNKNOWN_PRICE;
const costOf = (model, inTok, outTok) => (inTok * priceOf(model)[0] + outTok * priceOf(model)[1]) / 1e6;

const QUESTION = /^\s*(explain|what|why|how|which|where|who|when|is|are|does|do|can you (explain|tell)|tell me)\b/i;
const CHANGE = /\b(add|make|change|create|build|put|remove|delete|fix|give|turn|swap|replace|write|design)\b/i;

/** The typical real ÷ guessed ratio for recent requests, or 1 until there are enough of them. */
function correction(real, base) {
  const rows = db.prepare(`SELECT 1.0 * ${real} / ${base} AS r FROM usage
    WHERE status = 'ok' AND ${real} > 0 AND ${base} > 0 ORDER BY id DESC LIMIT 50`).all();
  if (rows.length < MIN_SAMPLES) return 1;
  const r = rows.map((x) => x.r).sort((a, b) => a - b)[Math.floor(rows.length / 2)];
  return Math.min(2.5, Math.max(0.4, r));
}

function estimate({ message, code, extraChars = 0, model }) {
  message = String(message || ''); code = String(code || '');
  const idea = readPrompt(message);
  const wants = idea.wanted.length;
  const question = QUESTION.test(message) && !CHANGE.test(message);
  const newGame = !question && (idea.isNew || Boolean(idea.genre && idea.fresh));

  const baseIn = Math.round(code.length / CODE_CHARS + (message.length + extraChars) / TEXT_CHARS + 50);
  let chars = 0;                                   // how much game code Pip will write
  if (newGame) chars = Math.min(24000, 4500 + 1300 * wants);
  else if (!question) chars = code.length + 350 + 600 * wants;
  const baseOut = Math.round(chars / CODE_CHARS + 350);

  const inTok = Math.round(baseIn * correction('in_tokens', 'base_in'));
  const outTok = Math.min(MAX_TOKENS, Math.round(baseOut * correction('out_tokens', 'base_out')));
  // Even a one-word change means sending the whole game back
  const tooBig = !question && !newGame && code.length / CODE_CHARS + 350 > MAX_TOKENS;

  const size = outTok < 2600 ? 'small' : outTok < 6000 ? 'medium' : 'big';
  let why;
  if (tooBig) why = 'This game is too long for Pip to rewrite in one go. You can still edit the code yourself.';
  else if (question) why = 'Pip only needs to explain, not write code.';
  else if (wants >= 3) why = `You've asked for ${wants} things at once. Try one at a time, so you can test each one.`;
  else if (newGame) why = 'Pip will write a first version. You can add more after you\'ve played it.';
  else if (code.length < 8000) why = 'One clear change is easy to test.';
  else why = 'Your game is getting long, and Pip rewrites all of it each time.';

  return {
    size, why, tooBig, baseIn, baseOut,
    usd: costOf(model, inTok, outTok),
    lowUsd: costOf(model, inTok, outTok * 0.7),
    highUsd: costOf(model, inTok * 1.1, Math.min(MAX_TOKENS, outTok * 1.5)),
    maxUsd: costOf(model, baseIn * 1.4, MAX_TOKENS), // can't cost more than this, near enough
  };
}

/* ---- the daily limit ---- */
let held = 0; // money set aside for requests still running, so several at once can't overshoot

const spentOn = (day) => db.prepare('SELECT COALESCE(SUM(cost_usd), 0) AS s FROM usage WHERE day = ?').get(day).s;
const messagesToday = (userId) => db.prepare('SELECT COUNT(*) AS n FROM usage WHERE user_id = ? AND day = ? AND status NOT LIKE \'error-%\'').get(userId, londonDay()).n;

/** Set aside the most this request could cost. Returns a release function, or null if there isn't enough left. */
function reserve(maxUsd) {
  if (spentOn(londonDay()) + held + maxUsd > getSettings().dailyUsd) return null;
  held += maxUsd;
  let done = false;
  return () => { if (!done) { done = true; held = Math.max(0, held - maxUsd); } };
}

function record({ userId = null, model, est, status, wroteCode = false, usage = null, billed = true }) {
  const known = usage && Number.isFinite(usage.input_tokens) && Number.isFinite(usage.output_tokens);
  const inTok = known ? usage.input_tokens + (usage.cache_creation_input_tokens || 0) + (usage.cache_read_input_tokens || 0) : null;
  const outTok = known ? usage.output_tokens : null;
  const cost = known ? costOf(model, inTok, outTok) : billed ? est.maxUsd : 0;
  // The account may have been deleted while Pip was working
  const owner = userId && db.prepare('SELECT id FROM users WHERE id = ?').get(userId) ? userId : null;
  db.prepare(`INSERT INTO usage (at, day, user_id, model, size, status, wrote_code, base_in, base_out, in_tokens, out_tokens, est_usd, cost_usd, assumed)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(Date.now(), londonDay(), owner, model, est.size, status, wroteCode ? 1 : 0, est.baseIn, est.baseOut, inTok, outTok, est.usd, cost, !known && billed ? 1 : 0);
}

/** Everything the admin overview needs. */
function report() {
  const today = londonDay();
  const byDay = new Map(db.prepare('SELECT day, COUNT(*) AS n, SUM(cost_usd) AS usd FROM usage GROUP BY day ORDER BY day DESC LIMIT 60').all().map((r) => [r.day, r]));
  const days = [];
  for (let i = 29; i >= 0; i--) {
    // Step from midday so clock changes can't skip or repeat a date
    const d = new Date(Date.parse(today + 'T12:00:00Z') - i * 864e5).toISOString().slice(0, 10);
    days.push({ day: d, messages: byDay.get(d)?.n || 0, usd: byDay.get(d)?.usd || 0 });
  }
  const sum = db.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(cost_usd), 0) AS usd FROM usage WHERE day LIKE ?').get(today.slice(0, 7) + '%');
  const acc = db.prepare('SELECT COUNT(*) AS n, SUM(est_usd) AS est, SUM(cost_usd) AS cost FROM usage WHERE status = \'ok\'').get();
  const recent = db.prepare(`SELECT u.at, u.model, u.size, u.status, u.wrote_code AS wroteCode, u.in_tokens AS inTokens, u.out_tokens AS outTokens,
      u.est_usd AS estUsd, u.cost_usd AS costUsd, u.assumed, users.username FROM usage u LEFT JOIN users ON users.id = u.user_id ORDER BY u.id DESC LIMIT 50`).all();
  return {
    today: { usd: spentOn(today), held, messages: byDay.get(today)?.n || 0 },
    month: { usd: sum.usd, messages: sum.n },
    accuracy: { samples: acc.n, needed: MIN_SAMPLES, estUsd: acc.est || 0, costUsd: acc.cost || 0, correcting: acc.n >= MIN_SAMPLES },
    days, recent,
  };
}

module.exports = { estimate, reserve, record, report, messagesToday, spentToday: () => spentOn(londonDay()), costOf, priceKnown: (m) => m in PRICES, MAX_TOKENS };
