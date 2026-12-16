const { createRouter } = require('../http/router');
const { requireAuth } = require('../middleware/auth');
const { runTransaction, localIsoDate } = require('../db/database');

const DELIVERY_FEE = 5;

function loadOrderWithItems(db, orderRow) {
  const items = db
    .prepare(
      `SELECT id, product_id, product_name, unit_price, quantity
       FROM order_items
       WHERE order_id = ?
       ORDER BY id ASC`
    )
    .all(orderRow.id)
    .map((item) => ({
      id: item.id,
      product_id: item.product_id,
      name: item.product_name,
      price: Number(item.unit_price),
      qty: item.quantity,
    }));

  return {
    id: orderRow.id,
    user_id: orderRow.user_id,
    name: orderRow.customer_name,
    email: orderRow.customer_email,
    date: orderRow.date,
    qty: orderRow.qty,
    delivery_fee: Number(orderRow.delivery_fee),
    total: Number(orderRow.total),
    status: orderRow.status,
    payment_method: orderRow.payment_method,
    payment_code: orderRow.payment_code,
    items,
  };
}

module.exports = function createOrdersRouter(db) {
  const router = createRouter();
  router.use(requireAuth(db));

  router.get('/', (req, res) => {
    const rows =
      req.user.role === 'fei'
        ? db.prepare('SELECT * FROM orders ORDER BY id DESC').all()
        : db
            .prepare(
              'SELECT * FROM orders WHERE user_id = ? OR customer_email = ? ORDER BY id DESC'
            )
            .all(req.user.id, req.user.email);

    res.json(rows.map((row) => loadOrderWithItems(db, row)));
  });

  router.get('/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID inválido.' });
    }
    const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    if (!row) return res.status(404).json({ error: 'Pedido não encontrado.' });

    const isOwner = row.user_id === req.user.id || row.customer_email === req.user.email;
    if (req.user.role !== 'fei' && !isOwner) {
      return res.status(403).json({ error: 'Acesso negado a este pedido.' });
    }

    res.json(loadOrderWithItems(db, row));
  });

  router.post('/', (req, res) => {
    const paymentMethod = String(req.body?.payment_method || 'cc');
    if (!['cc', 'pix', 'bol'].includes(paymentMethod)) {
      return res.status(400).json({ error: 'Forma de pagamento inválida.' });
    }

    if (paymentMethod === 'cc') {
      const card = req.body?.card || {};
      const number = String(card.number || '').replace(/\D/g, '');
      const holder = String(card.holder || '').trim();
      const expiry = String(card.expiry || '').trim();
      const cvv = String(card.cvv || '').trim();
      if (number.length < 13 || !holder || !/^\d\d\/\d\d$/.test(expiry) || cvv.length < 3) {
        return res.status(400).json({ error: 'Verifique os dados do cartão.' });
      }
    }

    const explicitItems = Array.isArray(req.body?.items) ? req.body.items : null;

    try {
      const createdOrder = runTransaction(db, () => {
        const sourceItems = explicitItems
          ? explicitItems.map((i) => ({
              product_id: Number(i.productId ?? i.product_id ?? i.id),
              quantity: Number.parseInt(i.quantity ?? i.q, 10),
            }))
          : db
              .prepare('SELECT product_id, quantity FROM cart_items WHERE user_id = ?')
              .all(req.user.id);

        if (!sourceItems.length) {
          const err = new Error('Carrinho vazio.');
          err.status = 400;
          throw err;
        }

        const resolvedItems = [];
        for (const item of sourceItems) {
          if (
            !Number.isInteger(item.product_id) ||
            item.product_id <= 0 ||
            !Number.isInteger(item.quantity) ||
            item.quantity <= 0
          ) {
            const err = new Error('Item de pedido inválido.');
            err.status = 400;
            throw err;
          }

          const prod = db
            .prepare('SELECT id, name, price, stock FROM products WHERE id = ?')
            .get(item.product_id);
          if (!prod) {
            const err = new Error('Produto não encontrado.');
            err.status = 404;
            throw err;
          }
          if (prod.stock < item.quantity) {
            const err = new Error(`Estoque insuficiente: ${prod.name}`);
            err.status = 400;
            throw err;
          }

          resolvedItems.push({
            product_id: prod.id,
            name: prod.name,
            price: Number(prod.price),
            quantity: item.quantity,
          });
        }

        for (const item of resolvedItems) {
          db.prepare('UPDATE products SET stock = stock - ? WHERE id = ?').run(
            item.quantity,
            item.product_id
          );
        }

        const subtotal = resolvedItems.reduce((sum, i) => sum + i.price * i.quantity, 0);
        const total = subtotal + DELIVERY_FEE;
        const totalQty = resolvedItems.reduce((sum, i) => sum + i.quantity, 0);

        const orderRes = db
          .prepare(
            `INSERT INTO orders (user_id, customer_name, customer_email, date, qty, delivery_fee, total, status, payment_method)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'Novo', ?)`
          )
          .run(
            req.user.id,
            req.user.name,
            req.user.email,
            localIsoDate(0),
            totalQty,
            DELIVERY_FEE,
            total,
            paymentMethod
          );

        const orderId = Number(orderRes.lastInsertRowid);
        let paymentCode = null;
        if (paymentMethod === 'pix') {
          paymentCode = `00020126pix.feiraslocais.${orderId}`;
        } else if (paymentMethod === 'bol') {
          paymentCode = `23790.12345 60000.${orderId} 12345.678901`;
        }
        if (paymentCode) {
          db.prepare('UPDATE orders SET payment_code = ? WHERE id = ?').run(paymentCode, orderId);
        }

        const insertItem = db.prepare(
          'INSERT INTO order_items (order_id, product_id, product_name, unit_price, quantity) VALUES (?, ?, ?, ?, ?)'
        );
        for (const item of resolvedItems) {
          insertItem.run(orderId, item.product_id, item.name, item.price, item.quantity);
        }

        if (!explicitItems) {
          db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(req.user.id);
        }

        const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
        return loadOrderWithItems(db, row);
      });

      res.status(201).json(createdOrder);
    } catch (err) {
      res.status(err.status || 500).json({ error: err.message || 'Erro ao finalizar pedido.' });
    }
  });

  router.patch('/:id/status', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID inválido.' });
    }

    const action = req.body?.action;
    const requestedStatus = req.body?.status;

    try {
      const updated = runTransaction(db, () => {
        const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
        if (!order) {
          const err = new Error('Pedido não encontrado.');
          err.status = 404;
          throw err;
        }

        const isFeirante = req.user.role === 'fei';
        const isOwner = order.user_id === req.user.id || order.customer_email === req.user.email;
        if (!isFeirante && !isOwner) {
          const err = new Error('Acesso negado a este pedido.');
          err.status = 403;
          throw err;
        }

        let nextStatus;
        if (action === 'advance') {
          if (!isFeirante) {
            const err = new Error('Apenas feirantes podem avançar o status do pedido.');
            err.status = 403;
            throw err;
          }
          if (order.status === 'Novo') nextStatus = 'Em andamento';
          else if (order.status === 'Em andamento') nextStatus = 'Concluído';
          else {
            const err = new Error('Este pedido não pode ser avançado.');
            err.status = 400;
            throw err;
          }
        } else if (action === 'cancel' || requestedStatus === 'Cancelado') {
          const canCancel = isFeirante
            ? order.status === 'Novo' || order.status === 'Em andamento'
            : order.status === 'Novo';
          if (!canCancel) {
            const err = new Error('Este pedido não pode ser cancelado.');
            err.status = 400;
            throw err;
          }
          nextStatus = 'Cancelado';
        } else if (
          isFeirante &&
          ['Novo', 'Em andamento', 'Concluído'].includes(requestedStatus)
        ) {
          nextStatus = requestedStatus;
        } else {
          const err = new Error('Transição de status inválida.');
          err.status = 400;
          throw err;
        }

        if (nextStatus === 'Cancelado' && order.status !== 'Cancelado') {
          const items = db
            .prepare('SELECT product_id, quantity FROM order_items WHERE order_id = ?')
            .all(id);
          for (const item of items) {
            if (item.product_id) {
              db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?').run(
                item.quantity,
                item.product_id
              );
            }
          }
        }

        db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(nextStatus, id);
        const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
        return loadOrderWithItems(db, row);
      });

      res.json(updated);
    } catch (err) {
      res.status(err.status || 500).json({ error: err.message || 'Erro ao atualizar pedido.' });
    }
  });

  return router;
};
