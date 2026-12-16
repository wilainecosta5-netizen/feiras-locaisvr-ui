const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { createDatabase, resolveDefaultDbPath } = require('../src/db/database');
const { createApp } = require('../src/app');

let db;
let server;
let baseUrl;

async function req(urlPath, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch (_) {}
  return { status: res.status, json, text };
}

test.before(async () => {
  db = createDatabase(':memory:');
  const app = createApp(db);
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, () => resolve()));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(() => resolve()));
  db.close();
});

test('health check and static frontend assets', async () => {
  const health = await req('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.json.ok, true);
  assert.equal(health.json.database, 'sqlite');

  const html = await req('/');
  assert.equal(html.status, 200);
  assert.match(html.text, /<title>Feiras Locais<\/title>/);

  const css = await req('/css/style.css');
  assert.equal(css.status, 200);

  const js = await req('/js/app.js');
  assert.equal(js.status, 200);

  const fav = await req('/favicon.svg');
  assert.equal(fav.status, 200);

  const favPublic = await req('/public/favicon.svg');
  assert.equal(favPublic.status, 200);

  const notFound = await req('/api/does-not-exist');
  assert.equal(notFound.status, 404);
});

test('authentication: login, me, register, logout', async () => {
  const unauth = await req('/api/auth/me');
  assert.equal(unauth.status, 401);

  const badLogin = await req('/api/auth/login', {
    method: 'POST',
    body: { email: 'cliente@feiras.com', password: 'wrongpassword' },
  });
  assert.equal(badLogin.status, 401);

  const reg = await req('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Novo Cliente',
      email: 'novo@feiras.com',
      password: 'password123',
      role: 'cli',
    },
  });
  assert.equal(reg.status, 201);
  assert.ok(reg.json.token);
  assert.equal(reg.json.user.email, 'novo@feiras.com');

  const dup = await req('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Outro',
      email: 'novo@feiras.com',
      password: 'password123',
      role: 'cli',
    },
  });
  assert.equal(dup.status, 409);

  const me = await req('/api/auth/me', { token: reg.json.token });
  assert.equal(me.status, 200);
  assert.equal(me.json.user.name, 'Novo Cliente');

  const logout = await req('/api/auth/logout', {
    method: 'POST',
    token: reg.json.token,
  });
  assert.equal(logout.status, 200);

  const afterLogout = await req('/api/auth/me', { token: reg.json.token });
  assert.equal(afterLogout.status, 401);
});

test('fairs, favorites, products, cart, orders, and participants end-to-end', async () => {
  const cliLogin = await req('/api/auth/login', {
    method: 'POST',
    body: { email: 'cliente@feiras.com', password: '123456' },
  });
  assert.equal(cliLogin.status, 200);
  const cliToken = cliLogin.json.token;

  const feiLogin = await req('/api/auth/login', {
    method: 'POST',
    body: { email: 'feirante@feiras.com', password: '123456' },
  });
  assert.equal(feiLogin.status, 200);
  const feiToken = feiLogin.json.token;

  // Fairs CRUD & RBAC
  const fairs = await req('/api/fairs?upcoming=true');
  assert.equal(fairs.status, 200);
  assert.equal(fairs.json.length, 3);

  const forbiddenFair = await req('/api/fairs', {
    method: 'POST',
    token: cliToken,
    body: { name: 'Teste', date: '2027-01-10', location: 'Praça' },
  });
  assert.equal(forbiddenFair.status, 403);

  const createdFair = await req('/api/fairs', {
    method: 'POST',
    token: feiToken,
    body: {
      name: 'Feira Especial',
      date: '2027-02-15',
      start_time: '09:00',
      end_time: '15:00',
      location: 'Parque Sul',
    },
  });
  assert.equal(createdFair.status, 201);
  const fairId = createdFair.json.id;

  const updatedFair = await req(`/api/fairs/${fairId}`, {
    method: 'PUT',
    token: feiToken,
    body: {
      name: 'Feira Especial Editada',
      date: '2027-02-16',
      start_time: '09:30',
      end_time: '16:00',
      location: 'Parque Sul II',
    },
  });
  assert.equal(updatedFair.status, 200);
  assert.equal(updatedFair.json.name, 'Feira Especial Editada');

  // Favorites toggle
  const favInitial = await req('/api/favorites', { token: cliToken });
  assert.equal(favInitial.status, 200);
  assert.deepEqual(favInitial.json.fairIds, [1]);

  const favToggleOn = await req(`/api/favorites/${fairId}/toggle`, {
    method: 'POST',
    token: cliToken,
  });
  assert.equal(favToggleOn.status, 200);
  assert.equal(favToggleOn.json.favorited, true);
  assert.ok(favToggleOn.json.fairIds.includes(fairId));

  const deletedFair = await req(`/api/fairs/${fairId}`, {
    method: 'DELETE',
    token: feiToken,
  });
  assert.equal(deletedFair.status, 200);

  // Products CRUD & stock
  const createdProd = await req('/api/products', {
    method: 'POST',
    token: feiToken,
    body: { emoji: '🥭', name: 'Manga Palmer', price: 10, stock: 5 },
  });
  assert.equal(createdProd.status, 201);
  const prodId = createdProd.json.id;

  const patchedStock = await req(`/api/products/${prodId}/stock`, {
    method: 'PATCH',
    token: feiToken,
    body: { delta: 2 },
  });
  assert.equal(patchedStock.status, 200);
  assert.equal(patchedStock.json.stock, 7);

  // Cart operations & stock limit enforcement
  const addCart = await req('/api/cart', {
    method: 'POST',
    token: cliToken,
    body: { productId: prodId, quantity: 3 },
  });
  assert.equal(addCart.status, 201);
  assert.equal(addCart.json.subtotal, 30);
  assert.equal(addCart.json.total, 35);

  const exceedCart = await req('/api/cart', {
    method: 'POST',
    token: cliToken,
    body: { productId: prodId, quantity: 10 },
  });
  assert.equal(exceedCart.status, 400);

  const updateCart = await req(`/api/cart/${prodId}`, {
    method: 'PATCH',
    token: cliToken,
    body: { delta: -1 },
  });
  assert.equal(updateCart.status, 200);
  assert.equal(updateCart.json.total_qty, 2);

  // Checkout via PIX (decrements stock & clears cart)
  const orderRes = await req('/api/orders', {
    method: 'POST',
    token: cliToken,
    body: { payment_method: 'pix' },
  });
  assert.equal(orderRes.status, 201);
  assert.equal(orderRes.json.total, 25);
  assert.equal(orderRes.json.status, 'Novo');
  assert.match(orderRes.json.payment_code, /^00020126pix\.feiraslocais\./);

  const cartAfterOrder = await req('/api/cart', { token: cliToken });
  assert.equal(cartAfterOrder.json.items.length, 0);

  const prodAfterOrder = await req(`/api/products/${prodId}`);
  assert.equal(prodAfterOrder.json.stock, 5);

  // Cancel order by client restores stock
  const cancelRes = await req(`/api/orders/${orderRes.json.id}/status`, {
    method: 'PATCH',
    token: cliToken,
    body: { action: 'cancel' },
  });
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.json.status, 'Cancelado');

  const prodAfterCancel = await req(`/api/products/${prodId}`);
  assert.equal(prodAfterCancel.json.stock, 7);

  // Feirante advance order
  const advRes = await req('/api/orders/1024/status', {
    method: 'PATCH',
    token: feiToken,
    body: { action: 'advance' },
  });
  assert.equal(advRes.status, 200);
  assert.equal(advRes.json.status, 'Em andamento');

  // Participants CRUD & RBAC
  const partForbidden = await req('/api/participants', { token: cliToken });
  assert.equal(partForbidden.status, 403);

  const partList = await req('/api/participants?type=Feirantes&status=ok', {
    token: feiToken,
  });
  assert.equal(partList.status, 200);
  assert.equal(partList.json.length, 2);

  const partCreate = await req('/api/participants', {
    method: 'POST',
    token: feiToken,
    body: { name: 'Pedro Alves', tel: '(86) 91234-5678', type: 'Visitante' },
  });
  assert.equal(partCreate.status, 201);
  assert.equal(partCreate.json.confirmed, false);

  const partToggle = await req(`/api/participants/${partCreate.json.id}/toggle`, {
    method: 'PATCH',
    token: feiToken,
  });
  assert.equal(partToggle.status, 200);
  assert.equal(partToggle.json.confirmed, true);

  const partDelete = await req(`/api/participants/${partCreate.json.id}`, {
    method: 'DELETE',
    token: feiToken,
  });
  assert.equal(partDelete.status, 200);
});

test('vercel serverless entrypoint works in VERCEL=1 mode using tmpdir', async () => {
  const prevVercel = process.env.VERCEL;
  const prevDbPath = process.env.DB_PATH;
  delete process.env.DB_PATH;
  process.env.VERCEL = '1';

  let vercelServer;
  try {
    const resolved = resolveDefaultDbPath();
    assert.equal(resolved, path.join(os.tmpdir(), 'feiras.sqlite'));

    const handler = require('../api/index');
    vercelServer = http.createServer(handler);
    await new Promise((resolve) => vercelServer.listen(0, () => resolve()));
    const { port } = vercelServer.address();
    const vUrl = `http://127.0.0.1:${port}`;

    const health = await fetch(`${vUrl}/api/health`).then((r) => r.json());
    assert.equal(health.ok, true);
    assert.equal(health.database, 'sqlite');

    const login = await fetch(`${vUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'cliente@feiras.com', password: '123456' }),
    }).then((r) => r.json());
    assert.ok(login.token);
    assert.equal(login.user.role, 'cli');

    // Simulate Vercel rewrite destination `/api/index.js?__path=auth/register`
    const vercelRewriteReg = await fetch(`${vUrl}/api/index.js?__path=auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Cadastro Vercel',
        email: 'vercel@feiras.com',
        password: 'password123',
        role: 'cli',
      }),
    });
    assert.equal(vercelRewriteReg.status, 201);
    const vercelRegJson = await vercelRewriteReg.json();
    assert.ok(vercelRegJson.token);
    assert.equal(vercelRegJson.user.email, 'vercel@feiras.com');

    const vercelRewriteHealth = await fetch(`${vUrl}/api/index.js?__path=health`);
    assert.equal(vercelRewriteHealth.status, 200);
    const vercelHealthJson = await vercelRewriteHealth.json();
    assert.equal(vercelHealthJson.ok, true);
  } finally {
    if (vercelServer) {
      await new Promise((resolve) => vercelServer.close(() => resolve()));
    }
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    if (prevDbPath === undefined) delete process.env.DB_PATH;
    else process.env.DB_PATH = prevDbPath;
  }
});
