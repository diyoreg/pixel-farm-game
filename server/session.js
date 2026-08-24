'use strict';

// Сессия — подписанная httpOnly-кука. Внутри только id игрока и время выпуска,
// подпись HMAC-SHA256 не даёт подменить id в браузере.

const crypto = require('node:crypto');

const COOKIE_NAME = 'farm_session';
const MAX_AGE_SEC = 30 * 24 * 3600;

let secret = process.env.SESSION_SECRET || '';
if (!secret) {
  secret = crypto.randomBytes(32).toString('hex');
  console.warn('[session] SESSION_SECRET не задан — сгенерирован временный.');
  console.warn('[session] После перезапуска все входы слетят. Для боевого запуска задайте свой.');
}

function hmac(payload) {
  return crypto.createHmac('sha256', secret).update(payload).digest('base64url');
}

function sign(playerId) {
  const payload = `${playerId}.${Date.now()}`;
  return `${payload}.${hmac(payload)}`;
}

/** Возвращает id игрока или null, если подпись не сходится либо кука протухла. */
function verify(value) {
  if (typeof value !== 'string') return null;
  const parts = value.split('.');
  if (parts.length !== 3) return null;

  const [id, issuedAt, mac] = parts;
  const expected = hmac(`${id}.${issuedAt}`);
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  const age = (Date.now() - Number(issuedAt)) / 1000;
  if (!Number.isFinite(age) || age < 0 || age > MAX_AGE_SEC) return null;
  return id;
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function attach(res, playerId) {
  const secure = process.env.COOKIE_SECURE === '1' ? '; Secure' : '';
  res.setHeader('Set-Cookie',
    `${COOKIE_NAME}=${sign(playerId)}; Max-Age=${MAX_AGE_SEC}; Path=/; HttpOnly; SameSite=Lax${secure}`);
}

function clear(res) {
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax`);
}

/** Кладёт req.playerId, если кука валидна. Ничего не блокирует. */
function middleware(req, res, next) {
  const raw = parseCookies(req.headers.cookie)[COOKIE_NAME];
  req.playerId = raw ? verify(raw) : null;
  next();
}

/** Пускает дальше только с живой сессией. */
function required(req, res, next) {
  if (!req.playerId) return res.status(401).json({ ok: false, error: 'Нужен вход' });
  next();
}

module.exports = { COOKIE_NAME, sign, verify, parseCookies, attach, clear, middleware, required };
