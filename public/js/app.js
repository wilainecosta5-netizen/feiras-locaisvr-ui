const $ = (s) => document.querySelector(s),
  esc = (s) =>
    String(s ?? '').replace(
      /[&<>"]/g,
      (c) =>
        ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
    );
const R = (v) => 'R$ ' + Number(v || 0).toFixed(2).replace('.', ',');
const dt = (s) => String(s || '').split('-').reverse().join('/');
const MN = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];
const FEE = 5;

const store = {
  get(k) {
    try {
      return localStorage.getItem(k);
    } catch (_) {
      return null;
    }
  },
  set(k, v) {
    try {
      if (v == null) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
    } catch (_) {}
  },
};

const D = {
  me: null,
  token: store.get('fl_token'),
  fairs: [],
  fav: [],
  prods: [],
  cart: { items: [], subtotal: 0, delivery_fee: 0, total: 0, total_qty: 0 },
  orders: [],
  parts: [],
};

let view = 'inicio',
  mon = { y: new Date().getFullYear(), m: new Date().getMonth() },
  tab = 'Todos',
  q = '',
  fs = '',
  reg = false,
  pm = 'cc',
  eye = false,
  menuOpen = false,
  booting = Boolean(D.token);

// Tema Claro/Escuro
const savedTheme = store.get('fl_theme');
if (savedTheme) document.documentElement.dataset.theme = savedTheme;
function toggleTheme() {
  const isDark =
    document.documentElement.dataset.theme === 'dark' ||
    (!document.documentElement.dataset.theme &&
      matchMedia('(prefers-color-scheme: dark)').matches);
  const next = isDark ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  store.set('fl_theme', next);
  render();
}

function toggleMenu(state) {
  menuOpen = typeof state === 'boolean' ? state : !menuOpen;
  const sb = $('aside'),
    bd = $('.sb-backdrop');
  if (sb) sb.classList.toggle('open', menuOpen);
  if (bd) bd.classList.toggle('open', menuOpen);
}

const today = () => {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
};
const up = () =>
  D.fairs
    .filter((f) => f.date >= today())
    .sort((a, b) => (a.date > b.date ? 1 : -1));

const NAV = {
  cli: [
    ['inicio', 'Início', '🏠'],
    ['explorar', 'Explorar Feiras', '📍'],
    ['carrinho', 'Carrinho', '🛒'],
    ['pedidos', 'Meus Pedidos', '📋'],
    ['favoritos', 'Favoritos', '⭐'],
  ],
  fei: [
    ['inicio', 'Dashboard', '🏠'],
    ['agenda', 'Agenda de Feiras', '📅'],
    ['part', 'Participantes', '👥'],
    ['pedidos', 'Pedidos', '📋'],
    ['estoque', 'Estoque', '📦'],
  ],
};

function toast(t) {
  const e = $('#ts');
  e.textContent = t;
  e.className = 'on';
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (e.className = ''), 2800);
}

async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body !== undefined && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (D.token) {
    headers.Authorization = `Bearer ${D.token}`;
  }

  const res = await fetch(`/api${path}`, {
    ...options,
    headers,
    body:
      options.body !== undefined && typeof options.body !== 'string'
        ? JSON.stringify(options.body)
        : options.body,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/login') && !path.startsWith('/auth/register')) {
      D.me = null;
      D.token = null;
      store.set('fl_token', null);
      render();
    }
    throw new Error(data.error || 'Erro ao comunicar com o servidor.');
  }
  return data;
}

async function loadAppData() {
  if (!D.me) return;
  const requests = [
    api('/fairs'),
    api('/products'),
    api('/orders'),
  ];
  if (D.me.role === 'cli') {
    requests.push(api('/favorites'), api('/cart'));
    const [fairs, prods, orders, favRes, cart] = await Promise.all(requests);
    D.fairs = fairs;
    D.prods = prods;
    D.orders = orders;
    D.fav = favRes.fairIds || [];
    D.cart = cart;
  } else {
    requests.push(api('/participants'));
    const [fairs, prods, orders, parts] = await Promise.all(requests);
    D.fairs = fairs;
    D.prods = prods;
    D.orders = orders;
    D.parts = parts;
    D.fav = [];
    D.cart = { items: [], subtotal: 0, delivery_fee: 0, total: 0, total_qty: 0 };
  }
}

function modal(t, body, ok) {
  const m = document.createElement('div');
  m.className = 'mo';
  m.innerHTML = `<div class=md><h3>${t}</h3><div>${body}</div><div class=ac><button class="b o" id=mc>${ok ? 'Cancelar' : 'Fechar'}</button>${ok ? '<button class=b id=ms>Salvar</button>' : ''}</div></div>`;
  document.body.append(m);
  const f = () => m.remove();
  m.querySelector('#mc').onclick = f;
  m.onclick = (e) => {
    if (e.target == m) f();
  };
  if (ok) {
    const saveBtn = m.querySelector('#ms');
    saveBtn.onclick = async () => {
      saveBtn.disabled = true;
      try {
        const res = await ok(m);
        if (res !== false) f();
      } catch (err) {
        toast(err.message);
      } finally {
        if (document.body.contains(saveBtn)) saveBtn.disabled = false;
      }
    };
  }
}

const v = (m, n) => m.querySelector('[name=' + n + ']').value.trim();
const head = (t, s, b = '') =>
  `<div class=hd><div><h1>${t}</h1><p class=mu>${s}</p></div>${b}</div>`;
const dbox = (f) =>
  `<div class=db><b>${f.date.slice(8)}</b><small>${MN[+f.date.slice(5, 7) - 1].slice(0, 3).toUpperCase()}</small></div>`;

function fairCard(f, adm) {
  const start = f.start_time || f.a;
  const end = f.end_time || f.b;
  const loc = f.location || f.p;
  return `<div class="card fr">${dbox(f)}<div><b>${esc(f.name)}</b><p>🕗 ${esc(start)} - ${esc(end)}</p><p>📍 ${esc(loc)}</p></div>${
    adm
      ? `<div style="display:flex;flex-direction:column;gap:5px;flex:none"><button class="b s" onclick="fairForm(${f.id})">Editar</button><button class="b s r" onclick="delFair(${f.id})">Excluir</button></div>`
      : D.me.role === 'cli'
        ? `<button class="b s o" style="font-size:18px;flex:none" title="Favoritar" onclick="fav(${f.id})">${D.fav.includes(f.id) ? '★' : '☆'}</button>`
        : ''
  }</div>`;
}

async function fav(id) {
  try {
    const res = await api(`/favorites/${id}/toggle`, { method: 'POST' });
    D.fav = res.fairIds;
    render();
  } catch (err) {
    toast(err.message);
  }
}

async function delFair(id) {
  if (!confirm('Excluir esta feira?')) return;
  try {
    await api(`/fairs/${id}`, { method: 'DELETE' });
    D.fairs = D.fairs.filter((f) => f.id != id);
    D.fav = D.fav.filter((x) => x != id);
    render();
    toast('Feira excluída');
  } catch (err) {
    toast(err.message);
  }
}

function fairForm(id, date) {
  const f = D.fairs.find((x) => x.id == id) || {
    name: '',
    date: date || '',
    start_time: '08:00',
    end_time: '17:00',
    location: '',
  };
  modal(
    id ? 'Editar feira' : 'Nova feira',
    `<label>Nome<input name=n value="${esc(f.name)}"></label>
     <label>Data<input type=date name=d value="${esc(f.date)}"></label>
     <div style="display:flex;gap:10px">
       <label style="flex:1">Início<input type=time name=a value="${esc(f.start_time)}"></label>
       <label style="flex:1">Fim<input type=time name=b value="${esc(f.end_time)}"></label>
     </div>
     <label>Local<input name=p value="${esc(f.location)}"></label>`,
    async (m) => {
      const o = {
        name: v(m, 'n'),
        date: v(m, 'd'),
        start_time: v(m, 'a'),
        end_time: v(m, 'b'),
        location: v(m, 'p'),
      };
      if (!o.name || !o.date || !o.location) {
        toast('Preencha nome, data e local');
        return false;
      }
      if (id) {
        const updated = await api(`/fairs/${id}`, { method: 'PUT', body: o });
        D.fairs = D.fairs.map((x) => (x.id == id ? updated : x));
      } else {
        const created = await api('/fairs', { method: 'POST', body: o });
        D.fairs.push(created);
      }
      render();
      toast('Feira salva');
    },
  );
}

const V = { cli: {}, fei: {} };

V.cli.inicio = () =>
  head(
    `Olá, ${esc(D.me.name.split(' ')[0])}! 👋`,
    'Acompanhe suas atividades na plataforma.',
  ) +
  `<div class=st>${[
    ['Meus Pedidos', D.orders.length, 'pedidos', 'Ver pedidos'],
    ['Favoritos', D.fav.length, 'favoritos', 'Ver favoritos'],
    ['No carrinho', D.cart.total_qty || 0, 'carrinho', 'Ver carrinho'],
  ]
    .map(
      (x) =>
        `<div class=card><small>${x[0]}</small><b>${x[1]}</b><a href="#${x[2]}">${x[3]}</a></div>`,
    )
    .join('')}</div>
<h2>Próximas Feiras <a class=lk href="#explorar">Ver todas</a></h2>
<div class=gr>${
    up()
      .slice(0, 3)
      .map((f) => fairCard(f))
      .join('') || '<p class=mu>Nenhuma feira agendada.</p>'
  }</div>`;

V.cli.explorar = () =>
  head('Explorar Feiras', 'Veja as feiras e monte seu pedido.') +
  `<div class=gr>${
    up()
      .map((f) => fairCard(f))
      .join('') || '<p class=mu>Nenhuma feira agendada.</p>'
  }</div>
<h2>Produtos</h2>
<div class=gr>${D.prods
    .map(
      (p) =>
        `<div class="card fr"><span class=em>${esc(p.emoji)}</span><div><b>${esc(p.name)}</b><p>${R(p.price)} · ${p.stock > 0 ? p.stock + ' em estoque' : 'Esgotado'}</p></div><button class="b s" style="flex:none" ${p.stock < 1 ? 'disabled' : ''} onclick="add(${p.id})">Adicionar</button></div>`,
    )
    .join('')}</div>`;

V.cli.favoritos = () =>
  head('Favoritos', 'Suas feiras favoritas.') +
  `<div class=gr>${
    D.fairs
      .filter((f) => D.fav.includes(f.id))
      .map((f) => fairCard(f))
      .join('') || '<p class=mu>Você ainda não favoritou nenhuma feira.</p>'
  }</div>`;

async function add(id) {
  try {
    const prod = D.prods.find((x) => x.id == id);
    D.cart = await api('/cart', { method: 'POST', body: { productId: id, quantity: 1 } });
    render();
    toast((prod ? prod.name : 'Produto') + ' adicionado');
  } catch (err) {
    toast(err.message);
  }
}

async function qty(id, d) {
  try {
    D.cart = await api(`/cart/${id}`, { method: 'PATCH', body: { delta: d } });
    render();
  } catch (err) {
    toast(err.message);
  }
}

function setPay(p) {
  pm = p;
  render();
}

V.cli.carrinho = () => {
  const it = D.cart.items || [];
  const sub = D.cart.subtotal || 0;
  return (
    head('Pagamento', 'Revise seu pedido e escolha a forma de pagamento.') +
    `<div class=two><div class=card><h3 style="margin-top:0">Seu pedido</h3>
${
  it
    .map(
      (
        p,
      ) => `<div class=ln><span>${esc(p.emoji)} ${esc(p.name)}<br><small class=mu>${R(p.price)} cada</small></span>
<span style="text-align:right;flex:none"><button class="b s o" onclick="qty(${p.product_id},-1)">−</button> <span style="display:inline-block;min-width:20px;text-align:center">${p.quantity}</span> <button class="b s o" onclick="qty(${p.product_id},1)">+</button><br><b>${R(p.price * p.quantity)}</b></span></div>`,
    )
    .join('') ||
  '<p class=mu>Carrinho vazio. <a href="#explorar">Explorar produtos</a></p>'
}
<div class=ln><span>Subtotal</span><b>${R(sub)}</b></div>
<div class=ln><span>Taxa de entrega</span><span>${it.length ? R(FEE) : R(0)}</span></div>
<div class="ln tot"><span>Total</span><span>${R(it.length ? sub + FEE : 0)}</span></div></div>
<div class=card><h3 style="margin-top:0">Forma de pagamento</h3>
${[
  ['cc', '💳 Cartão de Crédito'],
  ['pix', '⚡ PIX'],
  ['bol', '🧾 Boleto Bancário'],
]
  .map(
    (x) =>
      `<label class="pay ${pm == x[0] ? 'on' : ''}"><input type=radio name=pm ${pm == x[0] ? 'checked' : ''} onchange="setPay('${x[0]}')"> ${x[1]}</label>`,
  )
  .join('')}
${
  pm == 'cc'
    ? `<div style="margin-top:12px"><label>Número do cartão<input id=cn inputmode=numeric placeholder="0000 0000 0000 0000"></label>
<label>Nome no cartão<input id=ch></label>
<div style="display:flex;gap:10px"><label style="flex:1">Validade<input id=cv placeholder="MM/AA"></label>
<label style="flex:1">CVV<input id=cc inputmode=numeric maxlength=4></label></div></div>`
    : ''
}
<button class="b w" onclick="pay()">🔒 Finalizar pagamento</button>
<p class=mu style="text-align:center;font-size:13px">🔒 Ambiente 100% seguro</p></div></div>`
  );
};

async function pay() {
  if (!D.cart.items.length) return toast('Carrinho vazio');

  const body = { payment_method: pm };
  if (pm == 'cc') {
    const g = (n) => $('#' + n).value.trim();
    const card = {
      number: g('cn'),
      holder: g('ch'),
      expiry: g('cv'),
      cvv: g('cc'),
    };
    if (
      card.number.replace(/\D/g, '').length < 13 ||
      !card.holder ||
      !/^\d\d\/\d\d$/.test(card.expiry) ||
      card.cvv.length < 3
    ) {
      return toast('Verifique os dados do cartão');
    }
    body.card = card;
  }

  try {
    const created = await api('/orders', { method: 'POST', body });
    const [prods, orders, cart] = await Promise.all([
      api('/products'),
      api('/orders'),
      api('/cart'),
    ]);
    D.prods = prods;
    D.orders = orders;
    D.cart = cart;

    location.hash = 'pedidos';
    render();
    modal(
      'Pedido #' + created.id + ' realizado ✅',
      pm == 'cc'
        ? `<p>Pagamento de <b>${R(created.total)}</b> aprovado no cartão.</p>`
        : pm == 'pix'
          ? `<p>Pague <b>${R(created.total)}</b> com PIX (copia e cola):</p><input readonly value="${esc(created.payment_code)}" onclick="this.select()">`
          : `<p>Boleto de <b>${R(created.total)}</b> gerado:</p><input readonly value="${esc(created.payment_code)}" onclick="this.select()">`,
    );
  } catch (err) {
    toast(err.message);
  }
}

function pedidos() {
  const fe = D.me.role == 'fei',
    os = [...D.orders].sort((a, b) => b.id - a.id),
    n = (s) => os.filter((o) => o.status == s).length,
    low = D.prods.filter((p) => p.stock <= 3);
  return (
    head(
      fe ? 'Pedidos' : 'Meus Pedidos',
      fe ? 'Acompanhe e gerencie os pedidos recebidos.' : 'Acompanhe seus pedidos.',
    ) +
    `<div class=st>${[
      ['Novos', 'Novo'],
      ['Em andamento', 'Em andamento'],
      ['Concluídos', 'Concluído'],
      ['Cancelados', 'Cancelado'],
    ]
      .map((x) => `<div class=card><small>${x[0]}</small><b>${n(x[1])}</b></div>`)
      .join('')}</div>
  <div class=tw><table><tr><th>Pedido<th>Cliente<th>Data<th>Itens<th>Total<th>Status<th>Ações</tr>
  ${
    os
      .map(
        (
          o,
        ) => `<tr><td><b>#${o.id}</b><td>${esc(o.name)}<td>${dt(o.date)}<td>${o.qty}<td>${R(o.total)}<td><span class="pl ${o.status.split(' ')[0]}">${o.status}</span>
  <td style="white-space:nowrap"><button class="b s o" onclick="det(${o.id})">👁</button> ${fe && (o.status == 'Novo' || o.status == 'Em andamento') ? `<button class="b s" onclick="adv(${o.id})">${o.status == 'Novo' ? 'Iniciar' : 'Concluir'}</button> ` : ''}
  ${(fe ? o.status == 'Novo' || o.status == 'Em andamento' : o.status == 'Novo') ? `<button class="b s r" onclick="cancel(${o.id})">Cancelar</button>` : ''}</tr>`,
      )
      .join('') || '<tr><td colspan=7 class=mu>Nenhum pedido.</tr>'
  }
  </table></div>
  ${
    fe && low.length
      ? `<h2>Estoque baixo <a class=lk href="#estoque">Ver todos</a></h2>
  <div class=gr>${low.map((p) => `<div class="card fr"><span class=em>${esc(p.emoji)}</span><div><b>${esc(p.name)}</b><p>Estoque: ${p.stock} un.</p></div></div>`).join('')}</div>`
      : ''
  }`
  );
}

V.cli.pedidos = V.fei.pedidos = pedidos;

function det(id) {
  const o = D.orders.find((x) => x.id == id);
  if (!o) return;
  modal(
    'Pedido #' + id,
    `<p class=mu>${esc(o.name)} · ${dt(o.date)} · ${esc(o.status)}</p>${o.items.map((i) => `<div class=ln><span>${i.qty}× ${esc(i.name)}</span><span>${R(i.price * i.qty)}</span></div>`).join('')}<div class="ln tot"><span>Total</span><span>${R(o.total)}</span></div>`,
  );
}

async function adv(id) {
  try {
    const updated = await api(`/orders/${id}/status`, {
      method: 'PATCH',
      body: { action: 'advance' },
    });
    D.orders = D.orders.map((o) => (o.id == id ? updated : o));
    render();
    toast('Pedido atualizado');
  } catch (err) {
    toast(err.message);
  }
}

async function cancel(id) {
  if (!confirm('Cancelar este pedido?')) return;
  try {
    const updated = await api(`/orders/${id}/status`, {
      method: 'PATCH',
      body: { action: 'cancel' },
    });
    D.orders = D.orders.map((o) => (o.id == id ? updated : o));
    D.prods = await api('/products');
    render();
    toast('Pedido cancelado');
  } catch (err) {
    toast(err.message);
  }
}

V.fei.inicio = () =>
  head('Dashboard', `Olá, ${esc(D.me.name.split(' ')[0])}! Resumo da sua operação.`) +
  `<div class=st>${[
    ['Pedidos novos', D.orders.filter((o) => o.status == 'Novo').length],
    ['Feiras agendadas', up().length],
    ['Participantes', D.parts.length],
    [
      'Faturamento',
      R(
        D.orders
          .filter((o) => o.status == 'Concluído')
          .reduce((a, b) => a + b.total, 0),
      ),
    ],
  ]
    .map((x) => `<div class=card><small>${x[0]}</small><b>${x[1]}</b></div>`)
    .join('')}</div>
<h2>Próximas Feiras <a class=lk href="#agenda">Ver todas</a></h2>
<div class=gr>${
    up()
      .slice(0, 3)
      .map((f) => fairCard(f))
      .join('') || '<p class=mu>Nenhuma feira agendada.</p>'
  }</div>`;

function calGo(d) {
  mon.m += d;
  if (mon.m < 0) {
    mon.m = 11;
    mon.y--;
  }
  if (mon.m > 11) {
    mon.m = 0;
    mon.y++;
  }
  render();
}

V.fei.agenda = () => {
  const first = new Date(mon.y, mon.m, 1).getDay(),
    n = new Date(mon.y, mon.m + 1, 0).getDate(),
    ds = [...Array(first).fill(0), ...Array.from({ length: n }, (_, i) => i + 1)],
    ms = `${mon.y}-${String(mon.m + 1).padStart(2, '0')}-`;
  return (
    head(
      'Agenda de Feiras',
      'Gerencie as datas, horários e locais das feiras.',
      '<button class=b onclick="fairForm()">+ Nova Feira</button>',
    ) +
    `<div class=two><div class=card><div class=ln><button class="b s o" onclick="calGo(-1)">‹</button><b>${MN[mon.m]} ${mon.y}</b><button class="b s o" onclick="calGo(1)">›</button></div>
<div class=cal>${['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sab'].map((d) => `<small>${d}</small>`).join('')}${ds
      .map((d) => {
        if (!d) return '<span></span>';
        const k = ms + String(d).padStart(2, '0');
        return `<button class="${D.fairs.some((f) => f.date == k) ? 'h' : ''} ${k == today() ? 't' : ''}" title="Criar feira neste dia" onclick="fairForm(0,'${k}')">${d}</button>`;
      })
      .join('')}</div></div>
<div><h3 style="margin-top:0">Feiras cadastradas</h3><div style="display:grid;gap:10px">
${
  [...D.fairs]
    .sort((a, b) => (a.date > b.date ? 1 : -1))
    .map((f) => fairCard(f, 1))
    .join('') || '<p class=mu>Nenhuma feira.</p>'
}</div></div></div>`
  );
};

V.fei.part = () => {
  const list = D.parts.filter(
    (p) =>
      (tab == 'Todos' || p.type + 's' == tab) &&
      p.name.toLowerCase().includes(q.toLowerCase()) &&
      (!fs || (fs == 'ok') == p.confirmed),
  );
  return (
    head(
      'Participantes da Feira',
      'Gerencie feirantes e visitantes.',
      '<button class=b onclick="partForm()">+ Participante</button>',
    ) +
    `<div class=tabs>${['Todos', 'Feirantes', 'Visitantes'].map((t) => `<a class="${tab == t ? 'on' : ''}" onclick="tab='${t}';render()">${t} (${t == 'Todos' ? D.parts.length : D.parts.filter((p) => p.type + 's' == t).length})</a>`).join('')}</div>
<div class=bar><input id=sq placeholder="🔍 Buscar participante..." value="${esc(q)}" oninput="q=this.value;render();const e=$('#sq');e.focus();e.setSelectionRange(e.value.length,e.value.length)">
<select onchange="fs=this.value;render()"><option value="">Filtros: todos<option value=ok ${fs == 'ok' ? 'selected' : ''}>Confirmados<option value=no ${fs == 'no' ? 'selected' : ''}>Pendentes</select></div>
<div class=tw><table><tr><th>Participante<th>Tipo<th>Contato<th>Status<th>Ações</tr>
${
  list
    .map(
      (
        p,
      ) => `<tr><td style="white-space:nowrap"><span class=av>${esc(p.name[0])}</span>${esc(p.name)}<td>${esc(p.type)}<td style="white-space:nowrap">${esc(p.tel)}<td><span class="pl ${p.confirmed ? 'Confirmado' : 'Pendente'}">${p.confirmed ? 'Confirmado' : 'Pendente'}</span>
<td style="white-space:nowrap"><button class="b s o" onclick="tg(${p.id})">${p.confirmed ? 'Marcar pendente' : 'Confirmar'}</button> <button class="b s r" onclick="rm(${p.id})">✕</button></tr>`,
    )
    .join('') || '<tr><td colspan=5 class=mu>Nenhum participante encontrado.</tr>'
}</table></div>`
  );
};

async function tg(id) {
  try {
    const updated = await api(`/participants/${id}/toggle`, { method: 'PATCH' });
    D.parts = D.parts.map((p) => (p.id == id ? updated : p));
    render();
  } catch (err) {
    toast(err.message);
  }
}

async function rm(id) {
  if (!confirm('Remover participante?')) return;
  try {
    await api(`/participants/${id}`, { method: 'DELETE' });
    D.parts = D.parts.filter((x) => x.id != id);
    render();
  } catch (err) {
    toast(err.message);
  }
}

function partForm() {
  modal(
    'Novo participante',
    `<label>Nome<input name=n></label><label>Telefone<input name=t type=tel placeholder="(86) 9 0000-0000"></label><label>Tipo<select name=y><option>Feirante<option>Visitante</select></label>`,
    async (m) => {
      if (!v(m, 'n')) {
        toast('Informe o nome');
        return false;
      }
      const created = await api('/participants', {
        method: 'POST',
        body: { name: v(m, 'n'), tel: v(m, 't') || '-', type: v(m, 'y') },
      });
      D.parts.push(created);
      render();
      toast('Participante adicionado');
    },
  );
}

V.fei.estoque = () =>
  head('Estoque', 'Controle seus produtos.', '<button class=b onclick="prodForm()">+ Produto</button>') +
  `<div class=tw><table><tr><th>Produto<th>Preço<th>Estoque<th>Ações</tr>
${D.prods.map((p) => `<tr><td style="white-space:nowrap">${esc(p.emoji)} ${esc(p.name)}<td style="white-space:nowrap">${R(p.price)}<td style="white-space:nowrap"><button class="b s o" onclick="stk(${p.id},-1)">−</button> <b style="display:inline-block;min-width:24px;text-align:center;color:${p.stock <= 3 ? '#c0392b' : 'inherit'}">${p.stock}</b> <button class="b s o" onclick="stk(${p.id},1)">+</button><td><button class="b s r" onclick="delP(${p.id})">Excluir</button></tr>`).join('')}</table></div>`;

async function stk(id, d) {
  try {
    const updated = await api(`/products/${id}/stock`, {
      method: 'PATCH',
      body: { delta: d },
    });
    D.prods = D.prods.map((p) => (p.id == id ? updated : p));
    render();
  } catch (err) {
    toast(err.message);
  }
}

async function delP(id) {
  if (!confirm('Excluir produto?')) return;
  try {
    await api(`/products/${id}`, { method: 'DELETE' });
    D.prods = D.prods.filter((x) => x.id != id);
    render();
    toast('Produto excluído');
  } catch (err) {
    toast(err.message);
  }
}

function prodForm() {
  modal(
    'Novo produto',
    `<label>Nome<input name=n></label><label>Emoji<input name=e value="🥬"></label><label>Preço (R$)<input name=p type=number step=0.01 min=0></label><label>Estoque<input name=s type=number min=0 value=10></label>`,
    async (m) => {
      const price = parseFloat(v(m, 'p'));
      if (!v(m, 'n') || !(price >= 0)) {
        toast('Informe nome e preço');
        return false;
      }
      const created = await api('/products', {
        method: 'POST',
        body: {
          emoji: v(m, 'e') || '📦',
          name: v(m, 'n'),
          price,
          stock: Math.max(0, parseInt(v(m, 's'), 10) || 0),
        },
      });
      D.prods.push(created);
      render();
      toast('Produto adicionado');
    },
  );
}

let authPending = false;
async function login() {
  if (authPending) return;
  const g = (n) => $('#' + n).value.trim().toLowerCase(),
    em = g('em'),
    pw = $('#pw').value;
  if (!/^\S+@\S+\.\S+$/.test(em)) return toast('Informe um e-mail válido');
  if (pw.length < 6) return toast('A senha deve ter ao menos 6 caracteres');

  const btn = $('#r button[type=submit]');
  authPending = true;
  if (btn) btn.disabled = true;
  try {
    let res;
    if (reg) {
      const name = $('#nm').value.trim();
      if (!name) return toast('Informe seu nome');
      res = await api('/auth/register', {
        method: 'POST',
        body: { name, email: em, password: pw, role: $('#rl').value },
      });
    } else {
      res = await api('/auth/login', {
        method: 'POST',
        body: { email: em, password: pw },
      });
    }
    D.token = res.token;
    D.me = res.user;
    store.set('fl_token', D.token);
    await loadAppData();
    view = 'inicio';
    location.hash = 'inicio';
    render();
  } catch (err) {
    toast(err.message);
  } finally {
    authPending = false;
    if (btn && document.body.contains(btn)) btn.disabled = false;
  }
}

async function logout() {
  try {
    if (D.token) await api('/auth/logout', { method: 'POST' });
  } catch (_) {}
  D.me = null;
  D.token = null;
  D.fairs = [];
  D.prods = [];
  D.orders = [];
  D.parts = [];
  D.fav = [];
  D.cart = { items: [], subtotal: 0, delivery_fee: 0, total: 0, total_qty: 0 };
  menuOpen = false;
  store.set('fl_token', null);
  location.hash = '';
  render();
}

function render() {
  const el = $('#r');
  if (booting) {
    el.innerHTML = `<div class=lgn><div class=ic>🏪</div><p class=mu>Carregando Feiras Locais...</p></div>`;
    return;
  }

  if (!D.me) {
    el.innerHTML = `<div class=lgn><div class=ic>🏪</div><h1>${reg ? 'Criar conta' : 'Acesse sua conta'}</h1>
    <p class=mu>${reg ? 'Preencha seus dados' : 'Informe seus dados para entrar na conta'}</p>
    <form onsubmit="login();return false">
      ${reg ? '<label>Nome<input id=nm autocomplete=name></label><label>Eu sou<select id=rl><option value=cli>Cliente / Visitante<option value=fei>Feirante / Organizador</select></label>' : ''}
      <label>E-mail<input id=em type=email placeholder="seu@email.com" autocomplete=email></label>
      <label>Senha<div class=pw><input id=pw type="${eye ? 'text' : 'password'}" placeholder="Digite sua senha" autocomplete=current-password>
      <button type=button onclick="const i=$('#pw');i.type=i.type=='text'?'password':'text'">👁</button></div></label>
      ${reg ? '' : '<p style="text-align:right;margin:-4px 0 14px"><a class=lk onclick="toast(\'Enviamos instruções para seu e-mail (simulação)\')">Esqueceu sua senha?</a></p>'}
      <button class="b w" type=submit>${reg ? 'Criar conta' : 'Entrar'}</button>
    </form>
    <p class=mu>ou</p>
    <button class="b o w" onclick="reg=!reg;render()">${reg ? 'Já tenho conta' : 'Criar nova conta'}</button>
    <p class=mu style="font-size:13px">Ao continuar, você concorda com nossos Termos de Uso e Política de Privacidade.</p></div>`;
    return;
  }

  const role = D.me.role,
    keys = NAV[role].map((x) => x[0]),
    cartQty = D.cart.total_qty || 0;
  view = location.hash.slice(1);
  if (!keys.includes(view)) view = 'inicio';

  const isDark =
    document.documentElement.dataset.theme === 'dark' ||
    (!document.documentElement.dataset.theme &&
      matchMedia('(prefers-color-scheme: dark)').matches);

  const nav = NAV[role]
    .map(
      (x) =>
        `<a href="#${x[0]}" onclick="toggleMenu(false)" class="${view == x[0] ? 'on' : ''}"><span class=ico>${x[2]}</span><span class=lbl>${x[1]}</span>${x[0] == 'carrinho' && cartQty ? `<i class=bd>${cartQty}</i>` : ''}</a>`,
    )
    .join('');

  el.innerHTML = `
    <div class=app>
      <header class=topbar>
        <div style="display:flex;align-items:center;gap:12px">
          <button class=mbtn aria-label="Abrir menu" onclick="toggleMenu(true)">☰</button>
          <div class=topbar-brand>🏪 FEIRAS <span>LOCAIS</span></div>
        </div>
        <div class=topbar-actions>
          ${
            role === 'cli'
              ? `<a href="#carrinho" class="mbtn cart-mini" aria-label="Carrinho">🛒${cartQty ? `<i class=bd>${cartQty}</i>` : ''}</a>`
              : ''
          }
        </div>
      </header>

      <div class="sb-backdrop ${menuOpen ? 'open' : ''}" onclick="toggleMenu(false)"></div>

      <aside class="${menuOpen ? 'open' : ''}">
        <div class=sb-head>
          <div class=lg>
            <div class=lg-icon>🏪</div>
            <div><b>FEIRAS</b><span>LOCAIS</span></div>
          </div>
          <button class=sb-close aria-label="Fechar menu" onclick="toggleMenu(false)">✕</button>
        </div>

        <div class=nav-label>${role === 'fei' ? 'Gestão' : 'Navegação'}</div>
        <nav>${nav}</nav>

        <div class=sb-foot>
          <div class=user-box>
            <div class=user-av>${esc(D.me.name[0].toUpperCase())}</div>
            <div class=user-info>
              <b>${esc(D.me.name)}</b>
              <small>${role === 'fei' ? 'Feirante / Admin' : 'Cliente'}</small>
            </div>
          </div>
          <div class=sb-actions>
            <button class=sb-btn onclick="toggleTheme()" title="Alternar tema">${isDark ? '☀️ Claro' : '🌙 Escuro'}</button>
            <button class="sb-btn out" onclick="logout()">⎋ Sair</button>
          </div>
        </div>
      </aside>

      <main>${(V[role][view] || V[role].inicio)()}</main>
    </div>`;
}

addEventListener('hashchange', () => {
  menuOpen = false;
  render();
});

async function init() {
  render();
  if (D.token) {
    try {
      const meRes = await api('/auth/me');
      D.me = meRes.user;
      await loadAppData();
    } catch (_) {
      D.me = null;
      D.token = null;
      store.set('fl_token', null);
    }
  }
  booting = false;
  render();
}

init();
