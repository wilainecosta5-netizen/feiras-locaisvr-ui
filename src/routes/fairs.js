const { createRouter } = require('../http/router');
const { requireAuth, requireRole } = require('../middleware/auth');
const { localIsoDate } = require('../db/database');

function serializeFair(row) {
  return {
    id: row.id,
    name: row.name,
    date: row.date,
    start_time: row.start_time,
    end_time: row.end_time,
    location: row.location,
  };
}

function parseFairBody(body) {
  const name = String(body?.name || '').trim();
  const date = String(body?.date || '').trim();
  const start_time = String(body?.start_time || body?.a || '08:00').trim();
  const end_time = String(body?.end_time || body?.b || '17:00').trim();
  const location = String(body?.location || body?.p || '').trim();
  return { name, date, start_time, end_time, location };
}

module.exports = function createFairsRouter(db) {
  const router = createRouter();

  router.get('/', (req, res) => {
    const upcomingOnly = req.query.upcoming === 'true';
    const rows = upcomingOnly
      ? db
          .prepare('SELECT * FROM fairs WHERE date >= ? ORDER BY date ASC, start_time ASC')
          .all(localIsoDate(0))
      : db.prepare('SELECT * FROM fairs ORDER BY date ASC, start_time ASC').all();

    res.json(rows.map(serializeFair));
  });

  router.get('/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID inválido.' });
    }
    const row = db.prepare('SELECT * FROM fairs WHERE id = ?').get(id);
    if (!row) return res.status(404).json({ error: 'Feira não encontrada.' });
    res.json(serializeFair(row));
  });

  router.post('/', requireAuth(db), requireRole('fei'), (req, res) => {
    const { name, date, start_time, end_time, location } = parseFairBody(req.body);
    if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !location) {
      return res.status(400).json({ error: 'Preencha nome, data (YYYY-MM-DD) e local.' });
    }

    const result = db
      .prepare(
        'INSERT INTO fairs (name, date, start_time, end_time, location) VALUES (?, ?, ?, ?, ?)'
      )
      .run(name, date, start_time, end_time, location);

    const created = db.prepare('SELECT * FROM fairs WHERE id = ?').get(Number(result.lastInsertRowid));
    res.status(201).json(serializeFair(created));
  });

  router.put('/:id', requireAuth(db), requireRole('fei'), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID inválido.' });
    }
    const existing = db.prepare('SELECT * FROM fairs WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Feira não encontrada.' });

    const { name, date, start_time, end_time, location } = parseFairBody(req.body);
    if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !location) {
      return res.status(400).json({ error: 'Preencha nome, data (YYYY-MM-DD) e local.' });
    }

    db.prepare(
      'UPDATE fairs SET name = ?, date = ?, start_time = ?, end_time = ?, location = ? WHERE id = ?'
    ).run(name, date, start_time, end_time, location, id);

    const updated = db.prepare('SELECT * FROM fairs WHERE id = ?').get(id);
    res.json(serializeFair(updated));
  });

  router.delete('/:id', requireAuth(db), requireRole('fei'), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID inválido.' });
    }
    const info = db.prepare('DELETE FROM fairs WHERE id = ?').run(id);
    if (info.changes === 0) return res.status(404).json({ error: 'Feira não encontrada.' });
    res.json({ ok: true, id });
  });

  return router;
};
