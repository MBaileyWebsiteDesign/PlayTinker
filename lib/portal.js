/**
 * Web addresses for creator sign-in (/api/account) and the admin portal (/api/admin).
 * The /admin page itself is an empty shell: every number comes from here, after sign-in.
 */
const express = require('express');
const accounts = require('./accounts');
const costs = require('./costs');
const { getSettings, saveSettings, persistent } = require('./db');
const { aiEnabled, MODEL } = require('./pip');

const ipOf = (req) => req.get('fly-client-ip') || req.ip || 'unknown';
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
const send = (res, r, missing = 'That account no longer exists.') => {
  if (!r) return res.status(404).json({ error: missing });
  const { status, ...body } = r;
  res.status(status || 200).json(body);
};

// Private answers are never cached, and changes only count when they come from our own pages
function guard(req, res, next) {
  res.set('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    const origin = req.get('origin');
    let same = !origin;
    try { same = same || new URL(origin).host === req.get('host'); } catch (e) { same = false; }
    if (!same || !req.is('application/json')) return res.status(403).json({ error: 'That request didn\'t come from this site.' });
  }
  next();
}

/* ---- creators ---- */
const account = express.Router();
account.use(guard);
account.get('/', (req, res) => { const u = accounts.currentUser(req); res.json({ user: u ? { username: u.username } : null }); });
account.post('/sign-in', wrap(async (req, res) => send(res, await accounts.userSignIn(res, req.body?.username, req.body?.code, ipOf(req)))));
account.post('/sign-out', (req, res) => { accounts.endSession(req, res, 'user'); res.json({ ok: true }); });

/* ---- admin ---- */
const admin = express.Router();
admin.use(guard);
admin.get('/session', (req, res) => res.json({ ready: accounts.adminReady(), minLength: accounts.MIN_ADMIN_PASSWORD, signedIn: accounts.isAdmin(req) }));
admin.post('/sign-in', (req, res) => send(res, accounts.adminSignIn(res, req.body?.password, ipOf(req))));
admin.post('/sign-out', (req, res) => { accounts.endSession(req, res, 'admin'); res.json({ ok: true }); });

// Everything below needs an admin sign-in
admin.use((req, res, next) => (accounts.isAdmin(req) ? next() : res.status(401).json({ error: 'Please sign in.' })));
admin.get('/overview', (req, res) => res.json({
  ai: { keySet: aiEnabled(), model: MODEL, priceKnown: costs.priceKnown(MODEL) },
  persistent, settings: getSettings(), ...costs.report(),
}));
admin.put('/settings', (req, res) => {
  const r = saveSettings(req.body || {});
  send(res, r.error ? { status: 400, ...r } : r);
});
admin.get('/users', (req, res) => res.json({ users: accounts.listUsers() }));
admin.post('/users', wrap(async (req, res) => send(res, await accounts.createUser(req.body || {}))));
admin.post('/users/:id/code', wrap(async (req, res) => send(res, await accounts.resetCode(Number(req.params.id)))));
admin.patch('/users/:id', (req, res) => send(res, accounts.updateUser(Number(req.params.id), req.body || {})));
admin.delete('/users/:id', (req, res) => send(res, accounts.deleteUser(Number(req.params.id)) ? { ok: true } : null));

module.exports = { account, admin };
