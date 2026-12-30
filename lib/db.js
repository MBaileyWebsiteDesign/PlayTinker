/**
 * The site's small database (SQLite, built into Node, so nothing extra to install).
 *
 * On Fly it lives on the volume mounted at DATA_DIR. Without DATA_DIR (tests, quick local
 * runs) it is kept in memory and forgotten when the server stops.
 *
 * It never holds what people type, their code or Pip's replies: only accounts, settings
 * and numbers about each AI request.
 */
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const DIR = process.env.DATA_DIR || '';
if (DIR) fs.mkdirSync(DIR, { recursive: true });
const db = new DatabaseSync(DIR ? path.join(DIR, 'vibecodeplay.db') : ':memory:');

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 3000;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    code_hash TEXT NOT NULL,
    paused INTEGER NOT NULL DEFAULT 0,
    daily_messages INTEGER,            -- NULL = use the site-wide setting
    permission_at INTEGER NOT NULL,    -- when the admin confirmed adult / guardian permission
    created_at INTEGER NOT NULL,
    last_seen_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    kind TEXT NOT NULL,                -- 'admin' or 'user'
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    stamp TEXT NOT NULL DEFAULT '',    -- ties admin sessions to the current password
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS usage (
    id INTEGER PRIMARY KEY,
    at INTEGER NOT NULL,
    day TEXT NOT NULL,                 -- London date, e.g. 2026-12-30
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    model TEXT NOT NULL,
    size TEXT NOT NULL,
    status TEXT NOT NULL,              -- ok, too-long, unreadable, no-answer or error-<code>
    wrote_code INTEGER NOT NULL DEFAULT 0,
    base_in INTEGER NOT NULL, base_out INTEGER NOT NULL,   -- guess before self-correction
    in_tokens INTEGER, out_tokens INTEGER,
    est_usd REAL NOT NULL,
    cost_usd REAL NOT NULL,
    assumed INTEGER NOT NULL DEFAULT 0 -- 1 = real cost unknown, so the maximum was counted
  );
  CREATE INDEX IF NOT EXISTS usage_day ON usage(day);
  CREATE INDEX IF NOT EXISTS usage_user_day ON usage(user_id, day);
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`);

// Tidy up on start: old sign-ins, and usage records older than 13 months
db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
db.prepare('DELETE FROM usage WHERE at < ?').run(Date.now() - 396 * 864e5);

const londonDay = (t = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(t);

/* ---- settings the admin can change ---- */
const DEFAULTS = {
  aiOn: true,              // master switch for AI Pip
  access: 'users',         // who gets AI Pip: 'users' (signed in) or 'everyone'
  dailyUsd: 1,             // most to spend in one day, in US dollars
  dailyMessages: 20,       // AI messages per signed-in creator per day
};
const RULES = {
  aiOn: (v) => typeof v === 'boolean',
  access: (v) => v === 'users' || v === 'everyone',
  dailyUsd: (v) => typeof v === 'number' && v >= 0 && v <= 100,
  dailyMessages: (v) => Number.isInteger(v) && v >= 0 && v <= 500,
};
function getSettings() {
  const out = { ...DEFAULTS };
  for (const r of db.prepare('SELECT key, value FROM settings').all()) {
    if (r.key in DEFAULTS) out[r.key] = JSON.parse(r.value);
  }
  return out;
}
function saveSettings(changes) {
  for (const [k, v] of Object.entries(changes)) {
    if (!(k in RULES) || !RULES[k](v)) return { error: `That isn't a valid value for "${k}".` };
  }
  const put = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  for (const [k, v] of Object.entries(changes)) put.run(k, JSON.stringify(v));
  return { settings: getSettings() };
}

module.exports = { db, londonDay, getSettings, saveSettings, persistent: Boolean(DIR) };
