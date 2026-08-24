'use strict';

const path = require('path');
const express = require('express');

const { createRepository } = require('./server/repository');
const { createGoogleVerifier } = require('./server/auth');
const session = require('./server/session');

const app = express();
const PORT = process.env.PORT || 3000;
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';

const repo = createRepository(process.env.DATABASE_URL);
const verifyGoogle = createGoogleVerifier(GOOGLE_CLIENT_ID);

app.use(express.json({ limit: '256kb' }));
app.use(session.middleware);

// ── статика ────────────────────────────────────────────────────────────────
app.use(
  express.static(path.join(__dirname, 'public'), {
    extensions: ['html'],
    setHeaders(res, filePath) {
      if (/\.(js|css|html)$/.test(filePath)) res.setHeader('Cache-Control', 'no-cache');
    }
  })
);

// ── что умеет этот сервер ──────────────────────────────────────────────────
app.get('/api/config', (req, res) => {
  res.json({
    ok: true,
    googleClientId: GOOGLE_CLIENT_ID || null,
    authEnabled: Boolean(verifyGoogle),
    storage: repo.name
  });
});

app.get('/api/health', (req, res) => {
  res.json({ ok: true, storage: repo.name, auth: Boolean(verifyGoogle), uptime: process.uptime() });
});

// ── вход ───────────────────────────────────────────────────────────────────
app.post('/api/auth/google', async (req, res, next) => {
  try {
    if (!verifyGoogle) {
      return res.status(503).json({ ok: false, error: 'Вход через Google не настроен на сервере' });
    }
    const profile = await verifyGoogle(req.body && req.body.credential);
    const player = await repo.findOrCreateByGoogle(profile);
    session.attach(res, player.id);
    res.json({ ok: true, player });
  } catch (err) {
    console.warn('[auth] вход не удался:', err.message);
    res.status(401).json({ ok: false, error: 'Не удалось проверить токен Google' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  session.clear(res);
  res.json({ ok: true });
});

app.get('/api/me', async (req, res, next) => {
  try {
    if (!req.playerId) return res.json({ ok: true, player: null });
    const player = await repo.getPlayer(req.playerId);
    // игрока могли удалить из базы, пока кука жива
    if (!player) session.clear(res);
    res.json({ ok: true, player: player || null });
  } catch (err) {
    next(err);
  }
});

app.patch('/api/me', session.required, async (req, res, next) => {
  try {
    const name = String((req.body && req.body.name) || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!name) return res.status(400).json({ ok: false, error: 'Пустое имя' });
    const player = await repo.renamePlayer(req.playerId, name);
    if (!player) return res.status(404).json({ ok: false, error: 'Игрок не найден' });
    res.json({ ok: true, player });
  } catch (err) {
    next(err);
  }
});

// ── состояние ──────────────────────────────────────────────────────────────
// Идентификатор берётся из подписанной куки, а не из адреса: иначе чужой сейв
// читался бы и переписывался по одному лишь знанию id.
app.get('/api/state', session.required, async (req, res, next) => {
  try {
    res.json({ ok: true, state: await repo.loadState(req.playerId) });
  } catch (err) {
    next(err);
  }
});

app.put('/api/state', session.required, async (req, res, next) => {
  try {
    const state = req.body && req.body.state;
    if (!state || typeof state !== 'object' || Array.isArray(state)) {
      return res.status(400).json({ ok: false, error: 'Ожидался объект состояния' });
    }
    await repo.saveState(req.playerId, state);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

app.delete('/api/state', session.required, async (req, res, next) => {
  try {
    await repo.clearState(req.playerId);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('[error]', err);
  res.status(500).json({ ok: false, error: 'Внутренняя ошибка' });
});

async function start() {
  try {
    await repo.init();
  } catch (err) {
    console.error('[db] не удалось подготовить хранилище:', err.message);
    process.exit(1);
  }

  const server = app.listen(PORT, () => {
    console.log(`🌾  Ферма Чиназа: http://localhost:${PORT}`);
    console.log(`    хранилище: ${repo.name}${repo.name === 'memory' ? ' (без DATABASE_URL — сейвы живут до перезапуска)' : ''}`);
    console.log(`    вход через Google: ${verifyGoogle ? 'настроен' : 'выключен (нет GOOGLE_CLIENT_ID)'}`);
  });

  const stop = async () => {
    server.close();
    await repo.close();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

start();
