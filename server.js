'use strict';
// ============================================================================
// SHADDAI Games — minimal standalone server.
// Serves the arcade + games and the scalable SKILLPLAY ability API. Other
// endpoints from the full SHADDAI app are optional — the games degrade
// gracefully without them.
// ============================================================================
const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
app.disable('x-powered-by');
app.use((_req, res, next) => { res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' }); next(); });
app.use(express.json({ limit: '64kb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ── SKILLPLAY: agent real-skills → per-game abilities (scalable, deterministic)
app.use('/api/skillplay', require('./backend/skillplay-routes'));

// ── Minimal arcade result + leaderboard store ────────────────────────────────
const DATA = path.join(__dirname, 'data', 'arcade.json');
function load() { try { return JSON.parse(fs.readFileSync(DATA, 'utf8')); } catch { return { results: [] }; } }
function save(d) {
  try {
    fs.mkdirSync(path.dirname(DATA), { recursive: true });
    const tmp = DATA + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(d, null, 2));
    fs.renameSync(tmp, DATA); // atomic: a crash mid-write can't wipe the board
  } catch (_) {}
}

// SECURITY (L8): results come from the browser, so they are untrusted. Validate shape, clamp the score,
// rate-limit per IP, and flag every row as unverified (there is no server-side replay of the game).
const ID_RE = /^[A-Za-z0-9_.:-]{1,48}$/;
const MAX_SCORE = Number(process.env.ARCADE_MAX_SCORE) || 1e7;
const hits = new Map();
function limited(ip, max = 20, windowMs = 60_000) {
  const now = Date.now(), h = hits.get(ip) || { n: 0, t: now };
  if (now - h.t > windowMs) { h.n = 0; h.t = now; }
  h.n++; hits.set(ip, h);
  if (hits.size > 10_000) hits.clear();
  return h.n > max;
}
function cleanResult(r) {
  if (!r || typeof r !== 'object') return null;
  if (!ID_RE.test(String(r.game || ''))) return null;
  const opt = (v) => (typeof v === 'string' && ID_RE.test(v) ? v : null); // bad agent/mode is dropped, not fatal
  let score = null;
  if (r.score != null) {
    score = Number(r.score);
    if (!Number.isFinite(score) || score < 0 || score > MAX_SCORE) return null;
    score = Math.floor(score);
  }
  return { game: String(r.game), agent: opt(r.agent), score, win: r.win === true, mode: opt(r.mode), verified: false, at: Date.now() };
}

app.post('/api/arcade/result', (req, res) => {
  if (limited(req.ip)) return res.status(429).json({ ok: false, error: 'slow down' });
  const row = cleanResult(req.body);
  if (!row) return res.status(400).json({ ok: false, error: 'invalid result' });
  const d = load();
  d.results.push(row);
  if (d.results.length > 5000) d.results = d.results.slice(-5000);
  save(d);
  res.json({ ok: true });
});

app.get('/api/arcade/leaderboard', (req, res) => {
  const d = load();
  let rows = d.results.slice();
  if (req.query.game) rows = rows.filter(r => r.game === String(req.query.game));
  rows.sort((a, b) => (b.score || 0) - (a.score || 0));
  res.json({ ok: true, leaderboard: rows.slice(0, 100) });
});

// Optional catalogue endpoints — the arcade has built-in fallbacks if these 404,
// but returning an empty-ok keeps the console clean.
app.get('/api/arcade/games', (_req, res) => res.json({ ok: true, games: [] }));
app.get('/api/arcade/agents', (_req, res) => res.json({ ok: true, agents: [] }));

const PORT = process.env.PORT || 3200;
if (require.main === module) app.listen(PORT, () => console.log(`SHADDAI Games on http://localhost:${PORT}`));
module.exports = { app, cleanResult };
