const http = require('node:http');
const { createDatabase } = require('./src/db/database');
const { createApp } = require('./src/app');

const PORT = Number(process.env.PORT) || 3000;
const db = createDatabase();
const app = createApp(db);

if (require.main === module) {
  const server = http.createServer(app);
  server.listen(PORT, () => {
    console.log(`Feiras Locais rodando em http://localhost:${PORT}`);
  });

  function shutdown() {
    server.close(() => {
      try {
        db.close();
      } catch (_) {}
      process.exit(0);
    });
  }

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = app;
