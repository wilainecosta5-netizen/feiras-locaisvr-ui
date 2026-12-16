const { createRouter } = require('../http/router');
const { requireAuth, requireRole } = require('../middleware/auth');

function serializeParticipant(row) {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    tel: row.tel,
    confirmed: Boolean(row.confirmed),
  };
}

module.exports = function createParticipantsRouter(db) {
  const router = createRouter();
  router.use(requireAuth(db), requireRole('fei'));

  router.get('/', (req, res) => {
    const type = String(req.query.type || '').trim();
    const q = String(req.query.q || '').trim().toLowerCase();
    const status = String(req.query.status || '').trim();

    let rows = db.prepare('SELECT * FROM participants ORDER BY id ASC').all();
    rows = rows.filter((p) => {
      if (type && type !== 'Todos' && p.type + 's' !== type && p.type !== type) return false;
      if (q && !p.name.toLowerCase().includes(q)) return false;
      if (status === 'ok' && !p.confirmed) return false;
      if (status === 'no' && p.confirmed) return false;
      return true;
    });

    res.json(rows.map(serializeParticipant));
  });

  router.post('/', (req, res) => {
    const name = String(req.body?.name || '').trim();
    const tel = String(req.body?.tel || '-').trim() || '-';
    const type = req.body?.type === 'Visitante' ? 'Visitante' : 'Feirante';
    const confirmed = req.body?.confirmed ? 1 : 0;

    if (!name) {
      return res.status(400).json({ error: 'Informe o nome do participante.' });
    }

    const result = db
      .prepare('INSERT INTO participants (name, type, tel, confirmed) VALUES (?, ?, ?, ?)')
      .run(name, type, tel, confirmed);

    const created = db
      .prepare('SELECT * FROM participants WHERE id = ?')
      .get(Number(result.lastInsertRowid));
    res.status(201).json(serializeParticipant(created));
  });

  router.patch('/:id/toggle', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID inválido.' });
    }
    const existing = db.prepare('SELECT * FROM participants WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Participante não encontrado.' });

    const nextConfirmed = existing.confirmed ? 0 : 1;
    db.prepare('UPDATE participants SET confirmed = ? WHERE id = ?').run(nextConfirmed, id);
    const updated = db.prepare('SELECT * FROM participants WHERE id = ?').get(id);
    res.json(serializeParticipant(updated));
  });

  router.put('/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID inválido.' });
    }
    const existing = db.prepare('SELECT * FROM participants WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Participante não encontrado.' });

    const name = String(req.body?.name ?? existing.name).trim();
    const tel = String(req.body?.tel ?? existing.tel).trim() || '-';
    const type = req.body?.type === 'Visitante' ? 'Visitante' : req.body?.type === 'Feirante' ? 'Feirante' : existing.type;
    const confirmed =
      req.body?.confirmed !== undefined ? (req.body.confirmed ? 1 : 0) : existing.confirmed;

    if (!name) return res.status(400).json({ error: 'Informe o nome.' });

    db.prepare('UPDATE participants SET name = ?, type = ?, tel = ?, confirmed = ? WHERE id = ?').run(
      name,
      type,
      tel,
      confirmed,
      id
    );
    const updated = db.prepare('SELECT * FROM participants WHERE id = ?').get(id);
    res.json(serializeParticipant(updated));
  });

  router.delete('/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID inválido.' });
    }
    const info = db.prepare('DELETE FROM participants WHERE id = ?').run(id);
    if (info.changes === 0) return res.status(404).json({ error: 'Participante não encontrado.' });
    res.json({ ok: true, id });
  });

  return router;
};
