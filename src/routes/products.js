const { createRouter } = require('../http/router');
const { requireAuth, requireRole } = require('../middleware/auth');

function serializeProduct(row) {
  return {
    id: row.id,
    emoji: row.emoji,
    name: row.name,
    price: Number(row.price),
    stock: row.stock,
  };
}

module.exports = function createProductsRouter(db) {
  const router = createRouter();

  router.get('/', (_req, res) => {
    const rows = db.prepare('SELECT * FROM products ORDER BY id ASC').all();
    res.json(rows.map(serializeProduct));
  });

  router.get('/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID inválido.' });
    }
    const row = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    if (!row) return res.status(404).json({ error: 'Produto não encontrado.' });
    res.json(serializeProduct(row));
  });

  router.post('/', requireAuth(db), requireRole('fei'), (req, res) => {
    const name = String(req.body?.name || req.body?.n || '').trim();
    const emoji = String(req.body?.emoji || req.body?.e || '📦').trim() || '📦';
    const price = Number(req.body?.price ?? req.body?.p);
    const stock = Number.parseInt(req.body?.stock ?? req.body?.s ?? 0, 10);

    if (!name || !Number.isFinite(price) || price < 0) {
      return res.status(400).json({ error: 'Informe nome e preço válido.' });
    }
    const safeStock = Number.isFinite(stock) && stock >= 0 ? stock : 0;

    const result = db
      .prepare('INSERT INTO products (emoji, name, price, stock) VALUES (?, ?, ?, ?)')
      .run(emoji, name, price, safeStock);

    const created = db
      .prepare('SELECT * FROM products WHERE id = ?')
      .get(Number(result.lastInsertRowid));
    res.status(201).json(serializeProduct(created));
  });

  router.put('/:id', requireAuth(db), requireRole('fei'), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID inválido.' });
    }
    const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Produto não encontrado.' });

    const name = String(req.body?.name ?? req.body?.n ?? existing.name).trim();
    const emoji = String(req.body?.emoji ?? req.body?.e ?? existing.emoji).trim() || '📦';
    const price = Number(req.body?.price ?? req.body?.p ?? existing.price);
    const stock = Number.parseInt(req.body?.stock ?? req.body?.s ?? existing.stock, 10);

    if (!name || !Number.isFinite(price) || price < 0 || !Number.isInteger(stock) || stock < 0) {
      return res.status(400).json({ error: 'Dados do produto inválidos.' });
    }

    db.prepare('UPDATE products SET emoji = ?, name = ?, price = ?, stock = ? WHERE id = ?').run(
      emoji,
      name,
      price,
      stock,
      id
    );
    const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    res.json(serializeProduct(updated));
  });

  router.patch('/:id/stock', requireAuth(db), requireRole('fei'), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID inválido.' });
    }
    const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Produto não encontrado.' });

    let nextStock;
    if (req.body?.delta !== undefined) {
      const delta = Number.parseInt(req.body.delta, 10);
      if (!Number.isInteger(delta)) {
        return res.status(400).json({ error: 'Delta de estoque inválido.' });
      }
      nextStock = Math.max(0, existing.stock + delta);
    } else if (req.body?.stock !== undefined) {
      const stock = Number.parseInt(req.body.stock, 10);
      if (!Number.isInteger(stock) || stock < 0) {
        return res.status(400).json({ error: 'Estoque inválido.' });
      }
      nextStock = stock;
    } else {
      return res.status(400).json({ error: 'Informe delta ou stock.' });
    }

    db.prepare('UPDATE products SET stock = ? WHERE id = ?').run(nextStock, id);
    const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    res.json(serializeProduct(updated));
  });

  router.delete('/:id', requireAuth(db), requireRole('fei'), (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID inválido.' });
    }
    const info = db.prepare('DELETE FROM products WHERE id = ?').run(id);
    if (info.changes === 0) return res.status(404).json({ error: 'Produto não encontrado.' });
    res.json({ ok: true, id });
  });

  return router;
};
