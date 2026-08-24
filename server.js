'use strict';

const path = require('path');
const express = require('express');
const { createRepository } = require('./server/repository');

const app = express();
const PORT = process.env.PORT || 3000;

// Репозиторий состояния. Сейчас — in-memory заглушка.
// Чтобы перейти на PostgreSQL, достаточно выставить STORAGE=postgres
// и реализовать PostgresRepository в server/repository.js (интерфейс тот же).
const repo = createRepository(process.env.STORAGE || 'memory');

app.use(express.json({ limit: '256kb' }));

// ── Статика ────────────────────────────────────────────────────────────────
app.use(
  express.static(path.join(__dirname, 'public'), {
    extensions: ['html'],
    setHeaders(res, filePath) {
      // Игра целиком статична — в разработке кэш только мешает.
      if (/\.(js|css|html)$/.test(filePath)) res.setHeader('Cache-Control', 'no-cache');
    }
  })
);

// ── API состояния (опционально; фронтенд по умолчанию пишет в localStorage) ─
app.get('/api/state/:playerId', async (req, res, next) => {
  try {
    const state = await repo.load(req.params.playerId);
    res.json({ ok: true, state });
  } catch (err) {
    next(err);
  }
});

app.put('/api/state/:playerId', async (req, res, next) => {
  try {
    await repo.save(req.params.playerId, req.body && req.body.state);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

app.delete('/api/state/:playerId', async (req, res, next) => {
  try {
    await repo.clear(req.params.playerId);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

app.get('/api/health', (req, res) => {
  res.json({ ok: true, storage: repo.name, uptime: process.uptime() });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('[error]', err);
  res.status(500).json({ ok: false, error: String(err && err.message) });
});

app.listen(PORT, () => {
  console.log(`🌾  Ферма Чиназа запущена: http://localhost:${PORT}`);
  console.log(`    хранилище состояния: ${repo.name}`);
});
