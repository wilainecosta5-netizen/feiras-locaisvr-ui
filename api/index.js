const { createDatabase } = require('../src/db/database');
const { createApp } = require('../src/app');

let cachedApp;

function getApp() {
  if (!cachedApp) {
    const db = createDatabase();
    cachedApp = createApp(db);
  }
  return cachedApp;
}

module.exports = (req, res) => getApp()(req, res);
