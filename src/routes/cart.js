const { createRouter } = require('../http/router');
const { requireAuth } = require('../middleware/auth');

const DELIVERY_FEE = 5;

function getCartSnapshot(db, userId) {
  const rows = db
    .prepare(
      `SELECT c.product_id, c.quantity, p.emoji, p.name, p.price, p.stock
       FROM cart_items c
       JOIN products p ON p.id = c.product_id
       WHERE c.user_id = ?
       ORDER BY p.id ASC`
    )
    .all(userId);

  const items = rows.map((r) => ({
    product_id: r.product_id,
    emoji: r.emoji,
    name: r.name,
    price: Number(r.price),
    stock: r.stock,
    quantity: r.quantity,
  }));

  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const delivery_fee = items.length ? DELIVERY_FEE : 0;
  const total = subtotal + delivery_fee;
  const total_qty = items.reduce((sum, item) => sum + item.quantity, 0);

  return { items, subtotal, delivery_fee, total, total_qty };
}

module.exports = function createCartRouter(db) {
  const router = createRouter();
  router.use(requireAuth(db));

  router.get('/', (req, res) => {
    res.json(getCartSnapshot(db, req.user.id));
  });

  router.post('/', (req, res) => {
    const productId = Number(req.body?.productId ?? req.body?.product_id ?? req.body?.id);
    const quantity = Number.parseInt(req.body?.quantity ?? 1, 10);

    if (!Number.isInteger(productId) || productId <= 0 || !Number.isInteger(quantity) || quantity <= 0) {
      return res.status(400).json({ error: 'Produto ou quantidade inválidos.' });
    }

    const product = db.prepare('SELECT id, name, stock FROM products WHERE id = ?').get(productId);
    if (!product) {
      return res.status(404).json({ error: 'Produto não encontrado.' });
    }

    const existing = db
      .prepare('SELECT quantity FROM cart_items WHERE user_id = ? AND product_id = ?')
      .get(req.user.id, productId);

    const nextQty = (existing ? existing.quantity : 0) + quantity;
    if (nextQty > product.stock) {
      return res.status(400).json({ error: 'Estoque máximo atingido.' });
    }

    if (existing) {
      db.prepare('UPDATE cart_items SET quantity = ? WHERE user_id = ? AND product_id = ?').run(
        nextQty,
        req.user.id,
        productId
      );
    } else {
      db.prepare('INSERT INTO cart_items (user_id, product_id, quantity) VALUES (?, ?, ?)').run(
        req.user.id,
        productId,
        nextQty
      );
    }

    res.status(201).json(getCartSnapshot(db, req.user.id));
  });

  router.patch('/:productId', (req, res) => {
    const productId = Number(req.params.productId);
    if (!Number.isInteger(productId) || productId <= 0) {
      return res.status(400).json({ error: 'ID de produto inválido.' });
    }

    const product = db.prepare('SELECT id, stock FROM products WHERE id = ?').get(productId);
    if (!product) return res.status(404).json({ error: 'Produto não encontrado.' });

    const existing = db
      .prepare('SELECT quantity FROM cart_items WHERE user_id = ? AND product_id = ?')
      .get(req.user.id, productId);
    if (!existing) return res.status(404).json({ error: 'Item não está no carrinho.' });

    let nextQty;
    if (req.body?.delta !== undefined) {
      const delta = Number.parseInt(req.body.delta, 10);
      if (!Number.isInteger(delta)) {
        return res.status(400).json({ error: 'Delta inválido.' });
      }
      nextQty = existing.quantity + delta;
    } else if (req.body?.quantity !== undefined) {
      const quantity = Number.parseInt(req.body.quantity, 10);
      if (!Number.isInteger(quantity)) {
        return res.status(400).json({ error: 'Quantidade inválida.' });
      }
      nextQty = quantity;
    } else {
      return res.status(400).json({ error: 'Informe delta ou quantity.' });
    }

    if (nextQty <= 0) {
      db.prepare('DELETE FROM cart_items WHERE user_id = ? AND product_id = ?').run(
        req.user.id,
        productId
      );
    } else if (nextQty > product.stock) {
      return res.status(400).json({ error: 'Estoque máximo atingido.' });
    } else {
      db.prepare('UPDATE cart_items SET quantity = ? WHERE user_id = ? AND product_id = ?').run(
        nextQty,
        req.user.id,
        productId
      );
    }

    res.json(getCartSnapshot(db, req.user.id));
  });

  router.delete('/:productId', (req, res) => {
    const productId = Number(req.params.productId);
    if (!Number.isInteger(productId) || productId <= 0) {
      return res.status(400).json({ error: 'ID de produto inválido.' });
    }
    db.prepare('DELETE FROM cart_items WHERE user_id = ? AND product_id = ?').run(
      req.user.id,
      productId
    );
    res.json(getCartSnapshot(db, req.user.id));
  });

  router.delete('/', (req, res) => {
    db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(req.user.id);
    res.json(getCartSnapshot(db, req.user.id));
  });

  return router;
};
