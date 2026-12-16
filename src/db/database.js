const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { hashPassword } = require('../utils/crypto');

function resolveDefaultDbPath() {
  if (process.env.DB_PATH) return process.env.DB_PATH;
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join(os.tmpdir(), 'feiras.sqlite');
  }
  return path.join(__dirname, '..', '..', 'data', 'feiras.sqlite');
}

function localIsoDate(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Execute `fn()` inside an IMMEDIATE SQLite transaction, rolling back on error.
 */
function runTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch (_) {}
    throw err;
  }
}

function initSchema(db) {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
  db.exec(schemaSql);
}

function seedDatabase(db) {
  const row = db.prepare('SELECT COUNT(*) AS count FROM users').get();
  if (row.count > 0) return;

  runTransaction(db, () => {
    const insertUser = db.prepare(
      'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)'
    );
    insertUser.run(
      'Maria da Silva',
      'feirante@feiras.com',
      hashPassword('123456'),
      'fei'
    );
    const clienteRes = insertUser.run(
      'Carlos Alberto',
      'cliente@feiras.com',
      hashPassword('123456'),
      'cli'
    );
    const clienteId = Number(clienteRes.lastInsertRowid);

    const insertFair = db.prepare(
      'INSERT INTO fairs (name, date, start_time, end_time, location) VALUES (?, ?, ?, ?, ?)'
    );
    const f1 = insertFair.run(
      'Feira da Agricultura Familiar',
      localIsoDate(3),
      '08:00',
      '17:00',
      'Praça Central - Centro'
    );
    insertFair.run(
      'Feira de Produtos Orgânicos',
      localIsoDate(10),
      '07:00',
      '13:00',
      'Parque Municipal'
    );
    insertFair.run(
      'Feira de Artesanato Local',
      localIsoDate(17),
      '08:00',
      '16:00',
      'Centro Cultural'
    );

    db.prepare('INSERT INTO favorites (user_id, fair_id) VALUES (?, ?)').run(
      clienteId,
      Number(f1.lastInsertRowid)
    );

    const insertProduct = db.prepare(
      'INSERT INTO products (emoji, name, price, stock) VALUES (?, ?, ?, ?)'
    );
    const products = [
      ['🍯', 'Mel Orgânico', 25, 12],
      ['🧀', 'Queijo Minas', 18, 2],
      ['🍓', 'Geleia de Morango', 15, 2],
      ['🍞', 'Pão Caseiro', 12, 15],
      ['🥕', 'Cenoura Orgânica', 6, 30],
      ['🥑', 'Abacate', 20, 10],
      ['🍅', 'Tomate', 5, 25],
      ['🥦', 'Brócolis', 8, 15],
    ];
    for (const p of products) {
      insertProduct.run(...p);
    }

    const insertParticipant = db.prepare(
      'INSERT INTO participants (name, type, tel, confirmed) VALUES (?, ?, ?, ?)'
    );
    const participants = [
      ['Maria da Silva', 'Feirante', '(86) 99999-1111', 1],
      ['João Pereira', 'Feirante', '(86) 98888-2222', 1],
      ['Ana Paula Lima', 'Feirante', '(86) 97777-3333', 0],
      ['Carlos Alberto', 'Visitante', '(86) 96666-4444', 1],
      ['Juliana Costa', 'Visitante', '(86) 95555-5555', 1],
    ];
    for (const p of participants) {
      insertParticipant.run(...p);
    }

    const insertOrder = db.prepare(
      'INSERT INTO orders (id, user_id, customer_name, customer_email, date, qty, delivery_fee, total, status, payment_method) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    const insertOrderItem = db.prepare(
      'INSERT INTO order_items (order_id, product_id, product_name, unit_price, quantity) VALUES (?, ?, ?, ?, ?)'
    );
    const seedOrders = [
      [1024, null, 'Maria Souza', 'm@x.com', localIsoDate(-1), 3, 5, 75, 'Novo', 'cc'],
      [1023, null, 'João Lima', 'j@x.com', localIsoDate(-1), 4, 5, 80, 'Em andamento', 'pix'],
      [1022, null, 'Ana Paula', 'a@x.com', localIsoDate(-2), 4, 5, 120, 'Concluído', 'cc'],
      [1021, clienteId, 'Carlos Alberto', 'cliente@feiras.com', localIsoDate(-2), 3, 5, 75, 'Concluído', 'pix'],
      [1020, null, 'Juliana Silva', 'ju@x.com', localIsoDate(-3), 2, 5, 35, 'Concluído', 'bol'],
    ];
    for (const o of seedOrders) {
      insertOrder.run(...o);
      insertOrderItem.run(o[0], null, 'Pedido de exemplo', o[7] / o[5], o[5]);
    }
  });
}

/**
 * Open and initialize a SQLite database instance.
 */
function createDatabase(dbPath = resolveDefaultDbPath()) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') {
    try {
      db.exec('PRAGMA journal_mode = DELETE;');
    } catch (_) {}
  }
  initSchema(db);
  seedDatabase(db);
  return db;
}

module.exports = {
  createDatabase,
  resolveDefaultDbPath,
  runTransaction,
  localIsoDate,
};
