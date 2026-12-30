/**
 * Sign-in for creators and for the admin.
 *
 * Creators: the admin makes the account. It holds a nickname and nothing else about the person
 * (no email, real name or age). They sign in with a generated code, stored only as a hash.
 * Admin: one password, set as the ADMIN_PASSWORD secret. Without it the portal stays closed.
 */
const crypto = require('crypto');
const { promisify } = require('util');
const { db } = require('./db');
const { piiFindings } = require('./checks');
const { messagesToday } = require('./costs');

const scrypt = promisify(crypto.scrypt);
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const DAY = 864e5;
const LIFETIME = { admin: DAY / 2, user: 30 * DAY };
const COOKIE = { admin: 'vcp_admin', user: 'vcp_user' };
const MIN_ADMIN_PASSWORD = 12;

/* ---- sign-in codes: easy to read out and type, e.g. "maple-otter-comet-482" ---- */
const WORDS = ('acorn amber apple badger banjo basket beaver berry biscuit bubble button cactus candle canyon carrot castle cherry circus clover cobalt comet cookie copper coral cotton cricket crystal daisy dolphin donkey dragon eagle ember falcon feather fern forest fossil galaxy garden garlic ginger giraffe hazel helmet honey igloo island jacket jigsaw jungle kettle koala ladder lagoon lantern lemon lizard magnet mango maple marble meadow melon meteor mitten monkey muffin nectar nutmeg ocean olive orange orbit otter paddle panda parrot pebble pepper pickle pirate planet pocket pumpkin puzzle rabbit racket rainbow ribbon river robin rocket saddle sailor salmon scooter shadow silver sparrow spider sunset teapot thunder tiger timber toffee tomato tulip tunnel turtle velvet violet waffle walnut whistle willow window winter wizard yellow zebra').split(' ');
const newCode = () => [0, 1, 2].map(() => WORDS[crypto.randomInt(WORDS.length)]).join('-') + '-' + crypto.randomInt(100, 1000);
const tidyCode = (c) => String(c || '').slice(0, 80).toLowerCase().trim().replace(/[\s_-]+/g, '-');

async function hashCode(code) {
  const salt = crypto.randomBytes(16);
  return salt.toString('hex') + ':' + (await scrypt(code, salt, 32)).toString('hex');
}
async function codeMatches(code, stored) {
  const [salt, hash] = stored.split(':');
  return crypto.timingSafeEqual(await scrypt(code, Buffer.from(salt, 'hex'), 32), Buffer.from(hash, 'hex'));
}
const DUMMY = hashCode('nobody'); // checked when a name doesn't exist, so timing gives nothing away

/* ---- slow down guessing ---- */
const tries = new Map();
const WINDOW = 15 * 60 * 1000;
function tooMany(key, limit) {
  const now = Date.now();
  if (tries.size > 5000) for (const [k, v] of tries) if (now - v[v.length - 1] > WINDOW) tries.delete(k);
  const list = (tries.get(key) || []).filter((t) => now - t < WINDOW);
  if (list.length >= limit) return true;
  list.push(now);
  tries.set(key, list);
  return false;
}
const clearTries = (key) => tries.delete(key);

/* ---- sessions ---- */
const adminPassword = () => process.env.ADMIN_PASSWORD || '';
const adminStamp = () => sha('admin:' + adminPassword()); // changing the password signs everyone out
const adminReady = () => adminPassword().length >= MIN_ADMIN_PASSWORD;

function startSession(res, kind, userId = null) {
  const token = crypto.randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO sessions (token_hash, kind, user_id, stamp, expires_at) VALUES (?, ?, ?, ?, ?)')
    .run(sha(token), kind, userId, kind === 'admin' ? adminStamp() : '', Date.now() + LIFETIME[kind]);
  res.cookie(COOKIE[kind], token, cookieOptions(kind, LIFETIME[kind]));
}
const cookieOptions = (kind, maxAge) => ({
  httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production',
  path: kind === 'admin' ? '/api/admin' : '/api', ...(maxAge ? { maxAge } : {}),
});
function readToken(req, kind) {
  const hit = String(req.headers.cookie || '').split(';').map((c) => c.trim()).find((c) => c.startsWith(COOKIE[kind] + '='));
  return hit ? hit.slice(COOKIE[kind].length + 1) : null;
}
function endSession(req, res, kind) {
  const t = readToken(req, kind);
  if (t) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha(t));
  res.clearCookie(COOKIE[kind], cookieOptions(kind));
}
function isAdmin(req) {
  const t = readToken(req, 'admin');
  if (!t || !adminReady()) return false;
  return Boolean(db.prepare('SELECT 1 FROM sessions WHERE token_hash = ? AND kind = \'admin\' AND stamp = ? AND expires_at > ?').get(sha(t), adminStamp(), Date.now()));
}
function currentUser(req) {
  const t = readToken(req, 'user');
  if (!t) return null;
  const u = db.prepare(`SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE token_hash = ? AND kind = 'user' AND expires_at > ? AND paused = 0`).get(sha(t), Date.now());
  if (!u) return null;
  if (Date.now() - (u.last_seen_at || 0) > 60000) db.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').run(Date.now(), u.id);
  return u;
}

/* ---- signing in ---- */
const WAIT = { status: 429, error: 'Too many tries. Please wait 15 minutes, then try again.' };

function adminSignIn(res, password, ip) {
  if (!adminReady()) return { status: 503, error: 'The admin portal isn\'t set up yet.' };
  if (tooMany('admin:' + ip, 8)) return WAIT;
  const ok = crypto.timingSafeEqual(Buffer.from(sha(String(password || ''))), Buffer.from(sha(adminPassword())));
  if (!ok) return { status: 401, error: 'That password isn\'t right.' };
  clearTries('admin:' + ip);
  startSession(res, 'admin');
  return { ok: true };
}

async function userSignIn(res, username, code, ip) {
  const name = String(username || '').trim().slice(0, 40).toLowerCase();
  if (tooMany('ip:' + ip, 20) || tooMany('name:' + name, 10)) return WAIT;
  const u = db.prepare('SELECT * FROM users WHERE username = ?').get(name);
  const ok = await codeMatches(tidyCode(code), u ? u.code_hash : await DUMMY);
  if (!u || !ok) return { status: 401, error: 'That name and code don\'t match. Check them and try again.' };
  if (u.paused) return { status: 403, error: 'This account is paused. Ask the person who set it up.' };
  clearTries('name:' + name);
  startSession(res, 'user', u.id);
  return { ok: true, username: u.username };
}

/* ---- managing creators (admin only) ---- */
function listUsers() {
  const since = Date.now() - 30 * DAY;
  return db.prepare(`SELECT users.id, username, paused, daily_messages AS dailyMessages, permission_at AS permissionAt, users.created_at AS createdAt, last_seen_at AS lastSeenAt,
      COUNT(usage.id) AS messages30, COALESCE(SUM(usage.cost_usd), 0) AS usd30
    FROM users LEFT JOIN usage ON usage.user_id = users.id AND usage.at > ? GROUP BY users.id ORDER BY username`).all(since)
    .map((u) => ({ ...u, paused: Boolean(u.paused), messagesToday: messagesToday(u.id) }));
}
async function createUser({ username, permission }) {
  const name = String(username || '').trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{2,19}$/.test(name)) return { status: 400, error: 'Use 3 to 20 letters, numbers, dashes or underscores.' };
  if (piiFindings(name).length) return { status: 400, error: 'That looks like personal information. Choose a made-up nickname.' };
  if (permission !== true) return { status: 400, error: 'Please confirm that you have permission for this account.' };
  const code = newCode();
  const hash = await hashCode(code);
  if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(name)) return { status: 409, error: 'That nickname is already taken.' };
  const now = Date.now();
  db.prepare('INSERT INTO users (username, code_hash, permission_at, created_at) VALUES (?, ?, ?, ?)').run(name, hash, now, now);
  return { username: name, code };
}
async function resetCode(id) {
  const u = db.prepare('SELECT username FROM users WHERE id = ?').get(id);
  if (!u) return null;
  const code = newCode();
  db.prepare('UPDATE users SET code_hash = ? WHERE id = ?').run(await hashCode(code), id);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  clearTries('name:' + u.username.toLowerCase());
  return { username: u.username, code };
}
function updateUser(id, { paused, dailyMessages }) {
  if (!db.prepare('SELECT 1 FROM users WHERE id = ?').get(id)) return null;
  if (dailyMessages !== undefined) {
    if (dailyMessages !== null && !(Number.isInteger(dailyMessages) && dailyMessages >= 0 && dailyMessages <= 500)) return { status: 400, error: 'Use a whole number from 0 to 500, or leave it empty.' };
    db.prepare('UPDATE users SET daily_messages = ? WHERE id = ?').run(dailyMessages, id);
  }
  if (typeof paused === 'boolean') {
    db.prepare('UPDATE users SET paused = ? WHERE id = ?').run(paused ? 1 : 0, id);
    if (paused) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  }
  return { ok: true };
}
const deleteUser = (id) => db.prepare('DELETE FROM users WHERE id = ?').run(id).changes > 0;

module.exports = { adminReady, adminSignIn, isAdmin, userSignIn, currentUser, endSession, listUsers, createUser, resetCode, updateUser, deleteUser, MIN_ADMIN_PASSWORD };
