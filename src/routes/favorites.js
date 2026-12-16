const { createRouter } = require('../http/router');
const { requireAuth } = require('../middleware/auth');

function getFavoriteIds(db, userId) {
  return db
    .prepare('SELECT fair_id FROM favorites WHERE user_id = ? ORDER BY fair_id ASC')
    .all(userId)
    .map((r) => r.fair_id);
}

module.exports = function createFavoritesRouter(db) {
  const router = createRouter();
  router.use(requireAuth(db));

  router.get('/', (req, res) => {
    const fairIds = getFavoriteIds(db, req.user.id);
    const fairs = db
      .prepare(
        `SELECT f.* FROM fairs f
         JOIN favorites fav ON fav.fair_id = f.id
         WHERE fav.user_id = ?
         ORDER BY f.date ASC, f.start_time ASC`
      )
      .all(req.user.id);
    res.json({ fairIds, fairs });
  });

  router.post('/:fairId/toggle', (req, res) => {
    const fairId = Number(req.params.fairId);
    if (!Number.isInteger(fairId) || fairId <= 0) {
      return res.status(400).json({ error: 'ID de feira inválido.' });
    }

    const fair = db.prepare('SELECT id FROM fairs WHERE id = ?').get(fairId);
    if (!fair) return res.status(404).json({ error: 'Feira não encontrada.' });

    const existing = db
      .prepare('SELECT 1 FROM favorites WHERE user_id = ? AND fair_id = ?')
      .get(req.user.id, fairId);

    let favorited;
    if (existing) {
      db.prepare('DELETE FROM favorites WHERE user_id = ? AND fair_id = ?').run(
        req.user.id,
        fairId
      );
      favorited = false;
    } else {
      db.prepare('INSERT INTO favorites (user_id, fair_id) VALUES (?, ?)').run(
        req.user.id,
        fairId
      );
      favorited = true;
    }

    res.json({ fairId, favorited, fairIds: getFavoriteIds(db, req.user.id) });
  });

  router.post('/:fairId', (req, res) => {
    const fairId = Number(req.params.fairId);
    if (!Number.isInteger(fairId) || fairId <= 0) {
      return res.status(400).json({ error: 'ID de feira inválido.' });
    }
    const fair = db.prepare('SELECT id FROM fairs WHERE id = ?').get(fairId);
    if (!fair) return res.status(404).json({ error: 'Feira não encontrada.' });

    db.prepare('INSERT OR IGNORE INTO favorites (user_id, fair_id) VALUES (?, ?)').run(
      req.user.id,
      fairId
    );
    res.status(201).json({ fairId, favorited: true, fairIds: getFavoriteIds(db, req.user.id) });
  });

  router.delete('/:fairId', (req, res) => {
    const fairId = Number(req.params.fairId);
    if (!Number.isInteger(fairId) || fairId <= 0) {
      return res.status(400).json({ error: 'ID de feira inválido.' });
    }
    db.prepare('DELETE FROM favorites WHERE user_id = ? AND fair_id = ?').run(
      req.user.id,
      fairId
    );
    res.json({ fairId, favorited: false, fairIds: getFavoriteIds(db, req.user.id) });
  });

  return router;
};
