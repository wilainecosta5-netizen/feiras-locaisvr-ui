const fs = require('node:fs');
const path = require('node:path');
const { createRouter, serveStatic } = require('./http/router');

const createAuthRouter = require('./routes/auth');
const createFairsRouter = require('./routes/fairs');
const createFavoritesRouter = require('./routes/favorites');
const createProductsRouter = require('./routes/products');
const createCartRouter = require('./routes/cart');
const createOrdersRouter = require('./routes/orders');
const createParticipantsRouter = require('./routes/participants');

function createApp(db) {
  const app = createRouter();
  const publicDir = path.join(__dirname, '..', 'public');

  app.use(serveStatic(publicDir));
  app.use('/public', serveStatic(publicDir, '/'));

  app.get('/api/health', (_req, res) => {
    db.prepare('SELECT 1').get();
    res.json({
      ok: true,
      database: 'sqlite',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', createAuthRouter(db));
  app.use('/api/fairs', createFairsRouter(db));
  app.use('/api/favorites', createFavoritesRouter(db));
  app.use('/api/products', createProductsRouter(db));
  app.use('/api/cart', createCartRouter(db));
  app.use('/api/orders', createOrdersRouter(db));
  app.use('/api/participants', createParticipantsRouter(db));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Rota não encontrada.' });
  });

  app.get('*', (_req, res) => {
    const indexPath = path.join(publicDir, 'index.html');
    if (fs.existsSync(indexPath)) {
      return res.sendFile(indexPath);
    }
    res.status(404).json({ error: 'Página não encontrada.' });
  });

  return app.handler();
}

module.exports = { createApp };
