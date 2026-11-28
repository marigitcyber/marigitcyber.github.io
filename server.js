// Servidor: serve o site, cuida das contas (usuário e senha) e ajuda os navegadores a se encontrarem.
// O áudio e o vídeo NÃO passam por aqui, vão direto entre vocês (WebRTC).
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const db = require('./db')(process.env.DATABASE_URL);

const PORT = process.env.PORT || 3000;
const MAX_PEOPLE = 8; // limite por sala (conexão direta pesa acima disso)
const PUBLIC = path.join(__dirname, 'docs'); // a mesma pasta serve o site aqui e no GitHub Pages
// O site pode estar no GitHub Pages (outro endereço) e falar com este servidor.
const CORS = { 'Access-Control-Allow-Origin': process.env.ALLOWED_ORIGIN || '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};

/* ---------- Contas ---------- */
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const scrypt = (pw, salt) => new Promise((ok, no) => crypto.scrypt(pw, salt, 64, (e, k) => (e ? no(e) : ok(k))));
async function hashPw(pw) {
  const salt = crypto.randomBytes(16);
  return salt.toString('hex') + ':' + (await scrypt(pw, salt)).toString('hex');
}
async function checkPw(pw, stored) {
  const [s, h] = String(stored).split(':');
  const k = await scrypt(pw, Buffer.from(s, 'hex'));
  const a = Buffer.from(h, 'hex');
  return a.length === k.length && crypto.timingSafeEqual(a, k);
}
async function newSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  await db.createSession(userId, sha(token), Date.now() + 30 * 864e5);
  return token;
}

const clientIp = (req) => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
const tries = new Map();
function tooMany(ip) {
  const now = Date.now();
  const a = (tries.get(ip) || []).filter((t) => now - t < 600000);
  a.push(now);
  tries.set(ip, a);
  return a.length > 20;
}
const json = (res, code, obj) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', ...CORS });
  res.end(JSON.stringify(obj));
};
const readBody = (req) => new Promise((ok) => {
  let b = '';
  req.on('data', (c) => { b += c; if (b.length > 5000) req.destroy(); });
  req.on('end', () => { try { ok(JSON.parse(b)); } catch { ok({}); } });
  req.on('error', () => ok({}));
});

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;
async function api(req, res, url) {
  if (tooMany(clientIp(req))) return json(res, 429, { error: 'Muitas tentativas. Espere alguns minutos.' });
  const b = await readBody(req);
  const id = String(b.username || '').trim().toLowerCase();
  const password = String(b.password || '');

  if (url === '/api/register') {
    const email = String(b.email || '').trim().toLowerCase().slice(0, 120); // opcional, sem verificação
    if (!/^[a-z0-9_.]{3,20}$/.test(id)) return json(res, 400, { error: 'Nome de usuário: de 3 a 20 letras minúsculas, números, _ ou .' });
    if (email && !EMAIL_RE.test(email)) return json(res, 400, { error: 'Esse e-mail não parece válido. Corrija ou deixe em branco.' });
    if (password.length < 6 || password.length > 100) return json(res, 400, { error: 'A senha precisa ter de 6 a 100 caracteres.' });
    if (await db.userByName(id)) return json(res, 409, { error: 'Esse nome de usuário já existe. Escolha outro.' });
    if (email && (await db.userByEmail(email))) return json(res, 409, { error: 'Esse e-mail já está em uma conta. Entre com ela ou deixe o e-mail em branco.' });
    const name = String(b.name || '').trim().slice(0, 24) || id;
    const u = await db.createUser({ username: id, email: email || null, displayName: name, passHash: await hashPw(password) });
    if (!u) return json(res, 409, { error: 'Esse nome de usuário ou e-mail acabou de ser usado. Tente outro.' });
    return json(res, 200, { session: await newSession(u.id) });
  }
  if (url === '/api/login') {
    if (!id || !password) return json(res, 400, { error: 'Digite seu usuário (ou e-mail) e a senha.' });
    const u = id.includes('@') ? await db.userByEmail(id) : await db.userByName(id);
    if (!u || !(await checkPw(password, u.pass_hash))) return json(res, 401, { error: 'Usuário/e-mail ou senha incorretos.' });
    return json(res, 200, { session: await newSession(u.id) });
  }
  json(res, 404, { error: 'Não encontrado' });
}

const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
  if (url === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain', ...CORS });
    return res.end('ok');
  }
  if (req.method === 'GET' && url === '/api/status') return json(res, 200, { persistent: db.persistent });
  if (req.method === 'POST' && url.startsWith('/api/')) {
    return api(req, res, url).catch((e) => { console.error(e); json(res, 500, { error: 'Erro no servidor. Tente de novo.' }); });
  }
  const file = path.normalize(path.join(PUBLIC, url === '/' ? 'index.html' : url));
  if (!file.startsWith(PUBLIC)) {
    res.writeHead(403);
    return res.end();
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end(url === '/' ? 'Servidor no ar, mas a pasta docs/index.html não está no repositório. Envie a pasta docs para o GitHub.' : 'Não encontrado');
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});

/* ---------- Salas e tempo real ---------- */
const wss = new WebSocketServer({ server });
const rooms = new Map();   // sala -> Map(id -> ws)
const bans = new Map();    // sala -> Set(token / ip) (extra, além da conta)
const chats = new Map();   // sala aberta -> últimas mensagens
const music = new Map();   // sala -> fila de músicas compartilhada
const online = new Map();  // id da conta -> Set(ws)
let nextId = 1;

const okPhoto = (p) => (typeof p === 'string' && p.length < 30000 && /^data:image\/(jpeg|png|webp);base64,[\w+\/=]+$/.test(p) ? p : '');
const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const mstate = (r) => { if (!music.has(r)) music.set(r, { queue: [], index: -1, playing: false, pos: 0, at: Date.now() }); return music.get(r); };
const posNow = (m) => (m.playing ? m.pos + (Date.now() - m.at) / 1000 : m.pos);
const sendMusic = (members, m) => { for (const p of members.values()) send(p, { type: 'music', state: m, now: Date.now() }); };
const hostOf = (members) => (members.size ? members.keys().next().value : null);
const announceHost = (members) => { const id = hostOf(members); for (const p of members.values()) send(p, { type: 'host', id }); };

async function socialOf(userId) {
  const [fr, rq, gr] = await Promise.all([db.friends(userId), db.requests(userId), db.groups(userId)]);
  return {
    friends: fr.map((f) => ({ username: f.username, name: f.display_name, photo: f.photo, online: online.has(f.id) })),
    requests: rq.map((r) => ({ username: r.username, name: r.display_name, photo: r.photo })),
    groups: gr.map((g) => ({ name: g.name, code: g.code })),
  };
}
async function pushSocial(userId) {
  const set = online.get(userId);
  if (!set) return;
  const soc = await socialOf(userId);
  for (const w of set) send(w, { type: 'social', ...soc });
}
async function notifyFriends(userId) {
  for (const f of await db.friends(userId)) await pushSocial(f.id);
}

function leave(ws) {
  const room = ws.room;
  if (!room) return;
  ws.room = null;
  const members = rooms.get(room);
  if (!members) return;
  const eraHost = hostOf(members) === ws.id;
  members.delete(ws.id);
  if (!members.size) { rooms.delete(room); bans.delete(room); music.delete(room); chats.delete(room); return; }
  for (const p of members.values()) send(p, { type: 'peer-left', id: ws.id });
  if (eraHost) announceHost(members);
}

// Mensagem de grupo: guarda no banco, entrega a todos os membros online e a quem está na chamada do grupo.
async function deliverGroup(group, user, text) {
  await db.addGroupMessage(group.id, user.id, text);
  const ts = Date.now();
  for (const m of await db.groupMembers(group.id)) {
    for (const w of online.get(m.id) || []) send(w, { type: 'gmsg', code: group.code, name: user.name, username: user.username, text, ts });
  }
  for (const p of (rooms.get(group.code) || new Map()).values()) {
    const mine = p.user.id === user.id;
    send(p, { type: 'chat', from: mine ? p.id : 'u' + user.id, mine, name: user.name, text, ts });
  }
}
const isMember = async (group, userId) => (await db.groupMembers(group.id)).some((m) => m.id === userId);

async function handle(ws, raw) {
  let msg;
  try { msg = JSON.parse(raw); } catch { return; }

  if (msg.type === 'hello' && !ws.user) {
    const userId = await db.sessionUser(sha(msg.session || ''));
    const u = userId && (await db.userById(userId));
    if (!u) return send(ws, { type: 'auth-error' });
    ws.sessionHash = sha(msg.session);
    ws.user = { id: u.id, username: u.username, name: u.display_name, photo: u.photo, bio: u.bio };
    if (!online.has(u.id)) online.set(u.id, new Set());
    online.get(u.id).add(ws);
    send(ws, { type: 'hello', user: { username: u.username, name: u.display_name, photo: u.photo, bio: u.bio }, ...(await socialOf(u.id)) });
    return notifyFriends(u.id).catch(() => {});
  }
  if (!ws.user) return;

  if (msg.type === 'logout') {
    await db.deleteSession(ws.sessionHash);
    return ws.close();
  }

  if (msg.type === 'friend') {
    const other = await db.userByName(String(msg.username || '').trim().toLowerCase());
    if (!other) return send(ws, { type: 'notice', text: 'Usuário não encontrado.' });
    const a = msg.action;
    if (a === 'request') {
      const r = await db.addRequest(ws.user.id, other.id);
      const text = { self: 'Você não pode adicionar a si mesmo.', already: 'Vocês já são amigos.', accepted: `Agora você e ${other.display_name} são amigos.`, sent: `Pedido enviado para ${other.display_name}.` }[r];
      send(ws, { type: 'notice', text });
      if (r === 'sent') for (const w of online.get(other.id) || []) send(w, { type: 'notice', text: `${ws.user.name} quer ser seu amigo. Veja em Amigos.` });
    } else if (a === 'accept') await db.acceptRequest(ws.user.id, other.id);
    else if (a === 'decline') await db.declineRequest(ws.user.id, other.id);
    else if (a === 'remove') await db.removeFriend(ws.user.id, other.id);
    await pushSocial(ws.user.id);
    return pushSocial(other.id);
  }

  if (msg.type === 'group') {
    if (msg.action === 'create') {
      const name = String(msg.name || '').trim().slice(0, 30);
      if (!name) return;
      const slug = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) || 'grupo';
      await db.createGroup(ws.user.id, name, `g-${slug}-${crypto.randomBytes(2).toString('hex')}`);
    } else if (msg.action === 'leave') {
      const g = await db.groupByCode(String(msg.code || ''));
      if (g) await db.removeMember(g.id, ws.user.id);
    }
    return pushSocial(ws.user.id);
  }

  if (msg.type === 'gopen' || msg.type === 'gsend' || msg.type === 'gadd') {
    const group = await db.groupByCode(String(msg.code || ''));
    if (!group || !(await isMember(group, ws.user.id))) return send(ws, { type: 'notice', text: 'Você não faz parte desse grupo.' });
    if (msg.type === 'gsend') {
      const text = String(msg.text || '').trim().slice(0, 500);
      return text ? deliverGroup(group, ws.user, text) : undefined;
    }
    if (msg.type === 'gadd') {
      const friend = (await db.friends(ws.user.id)).find((f) => f.username === String(msg.username || ''));
      if (!friend) return send(ws, { type: 'notice', text: 'Só dá para adicionar amigos.' });
      await db.addMember(group.id, friend.id);
      for (const w of online.get(friend.id) || []) send(w, { type: 'notice', text: `${ws.user.name} adicionou você ao grupo ${group.name}.` });
      pushSocial(friend.id).catch(() => {});
    }
    const mem = await db.groupMembers(group.id);
    const hist = await db.groupMessages(group.id, 100);
    return send(ws, {
      type: 'ghist', code: group.code, name: group.name,
      members: mem.map((u) => ({ username: u.username, name: u.display_name, online: online.has(u.id) })),
      messages: hist.map((m) => ({ name: m.name, username: m.username, text: m.text, ts: m.ts })),
    });
  }

  if (msg.type === 'invite') {
    const friend = (await db.friends(ws.user.id)).find((f) => f.username === String(msg.username || ''));
    const room = String(msg.room || '').slice(0, 40);
    if (!friend || !room) return;
    for (const w of online.get(friend.id) || []) send(w, { type: 'invite', from: ws.user.name, room });
    return send(ws, { type: 'notice', text: `Convite enviado para ${friend.display_name}.` });
  }

  if (msg.type === 'profile') {
    const name = String(msg.name || '').trim().slice(0, 24) || ws.user.name;
    Object.assign(ws.user, { name, photo: okPhoto(msg.photo), bio: String(msg.bio || '').slice(0, 140) });
    await db.updateProfile(ws.user.id, { displayName: ws.user.name, photo: ws.user.photo, bio: ws.user.bio });
    if (ws.room) {
      Object.assign(ws, { name: ws.user.name, photo: ws.user.photo, bio: ws.user.bio });
      for (const p of rooms.get(ws.room).values()) if (p !== ws) send(p, { type: 'profile', id: ws.id, name: ws.name, photo: ws.photo, bio: ws.bio });
    }
    return notifyFriends(ws.user.id).catch(() => {});
  }

  if (msg.type === 'join' && !ws.room) {
    const room = String(msg.room || '').trim().toLowerCase().slice(0, 40);
    if (!room) return;
    const token = String(msg.token || '').slice(0, 80);
    const bs = bans.get(room);
    if ((await db.isBanned(room, ws.user.id)) || (bs && ((token && bs.has(token)) || bs.has('ip:' + ws.ip)))) return send(ws, { type: 'banned' });
    let group = null;
    if (room.startsWith('g-')) {
      group = await db.groupByCode(room);
      if (!group) return send(ws, { type: 'notice', text: 'Esse grupo não existe.' });
    }
    if (group) { await db.addMember(group.id, ws.user.id); pushSocial(ws.user.id).catch(() => {}); }
    // daqui até entrar na sala não há mais "await": duas pessoas entrando juntas não criam salas separadas
    const members = rooms.get(room) || new Map();
    if (members.size >= MAX_PEOPLE) return send(ws, { type: 'full' });

    Object.assign(ws, { room, token, group, name: ws.user.name, photo: ws.user.photo, bio: ws.user.bio, uid: ws.user.username });
    rooms.set(room, members);
    send(ws, {
      type: 'joined',
      id: ws.id,
      hostId: members.size ? hostOf(members) : ws.id,
      peers: [...members.values()].map((p) => ({ id: p.id, name: p.name, photo: p.photo, bio: p.bio, uid: p.uid })),
    });
    members.set(ws.id, ws);
    const mm = music.get(room);
    if (mm && mm.queue.length) send(ws, { type: 'music', state: mm, now: Date.now() });
    for (const p of members.values()) if (p !== ws) send(p, { type: 'peer-joined', id: ws.id, name: ws.name, photo: ws.photo, bio: ws.bio, uid: ws.uid });
    const hist = group
      ? (await db.groupMessages(group.id, 50)).map((m) => ({ type: 'chat', from: 'u' + m.user_id, mine: m.user_id === ws.user.id, name: m.name, text: m.text, ts: m.ts }))
      : chats.get(room) || [];
    send(ws, { type: 'chat-history', messages: hist });
    return;
  }

  if (!ws.room) return;
  const members = rooms.get(ws.room);

  if (msg.type === 'signal') {
    const out = { type: 'signal', from: ws.id, name: ws.name, data: msg.data };
    if (msg.to) {
      const target = members.get(msg.to);
      if (target) send(target, out);
    } else {
      for (const p of members.values()) if (p !== ws) send(p, out);
    }
  } else if (msg.type === 'kick' || msg.type === 'ban') {
    if (hostOf(members) !== ws.id) return; // só o anfitrião
    const target = members.get(String(msg.id));
    if (!target || target === ws) return;
    if (msg.type === 'ban') { // expulsar: não volta mais (conta, aparelho e rede)
      await db.addBan(ws.room, target.user.id);
      if (!bans.has(ws.room)) bans.set(ws.room, new Set());
      const bs = bans.get(ws.room);
      if (target.token) bs.add(target.token);
      if (target.ip && target.ip !== ws.ip) bs.add('ip:' + target.ip);
    }
    send(target, { type: 'kicked', ban: msg.type === 'ban' });
    leave(target);
    target.close();
    setTimeout(() => target.terminate(), 1500);
  } else if (msg.type === 'chat') {
    const text = String(msg.text || '').trim().slice(0, 500);
    if (!text) return;
    const out = { type: 'chat', from: ws.id, name: ws.name, text, ts: Date.now() };
    if (msg.to) { // privado: só quem recebe e quem envia
      const t = members.get(String(msg.to));
      if (!t) return;
      out.to = t.id;
      send(t, out);
      send(ws, out);
    } else {
      if (ws.group) return deliverGroup(ws.group, ws.user, text); // grupo: histórico permanente
      const h = chats.get(ws.room) || [];
      h.push(out);
      if (h.length > 50) h.shift();
      chats.set(ws.room, h);
      for (const p of members.values()) send(p, out);
    }
  } else if (msg.type === 'music') {
    const m = mstate(ws.room);
    const a = msg.action;
    const n = m.queue.length;
    const go = (i) => { m.index = i; m.pos = 0; m.at = Date.now(); m.playing = true; };
    if (a === 'add' && msg.item && n < 100 && /^[\w:-]{3,64}$/.test(String(msg.item.ref))) {
      m.queue.push({ kind: ['playlist', 'spotify'].includes(msg.item.kind) ? msg.item.kind : 'video', ref: msg.item.ref, title: String(msg.item.title || '').slice(0, 100) });
      if (m.index < 0) go(0);
    } else if (a === 'remove' && Number.isInteger(msg.index) && msg.index >= 0 && msg.index < n) {
      m.queue.splice(msg.index, 1);
      if (!m.queue.length) { m.index = -1; m.playing = false; m.pos = 0; }
      else if (msg.index < m.index) m.index--;
      else if (msg.index === m.index) go(Math.min(m.index, m.queue.length - 1));
    } else if (a === 'select' && Number.isInteger(msg.index) && msg.index >= 0 && msg.index < n) go(msg.index);
    else if (a === 'next' && n) go((m.index + 1) % n);
    else if (a === 'prev' && n) go((m.index - 1 + n) % n);
    else if (a === 'ended' && n && msg.index === m.index) go((m.index + 1) % n);
    else if (a === 'pause' && n) { m.pos = posNow(m); m.playing = false; m.at = Date.now(); }
    else if (a === 'play' && n) { m.playing = true; m.at = Date.now(); }
    else return;
    sendMusic(members, m);
  }
}

wss.on('connection', (ws, req) => {
  ws.id = String(nextId++);
  ws.ip = clientIp(req);
  ws.room = null;
  ws.user = null;
  ws.alive = true;
  ws.queue = Promise.resolve(); // processa uma mensagem por vez, na ordem
  ws.on('pong', () => (ws.alive = true));
  ws.on('message', (raw) => {
    ws.queue = ws.queue.then(() => handle(ws, raw)).catch((e) => console.error('Erro:', e));
  });
  ws.on('close', () => {
    leave(ws);
    if (!ws.user) return;
    const set = online.get(ws.user.id);
    if (set) {
      set.delete(ws);
      if (!set.size) { online.delete(ws.user.id); notifyFriends(ws.user.id).catch(() => {}); }
    }
  });
});

// Mantém as conexões vivas em hospedagens que derrubam conexões ociosas
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
}, 30000);

db.init()
  .then(() => server.listen(PORT, '0.0.0.0', () => console.log(`Rodando na porta ${PORT}. Banco: ${db.kind}`)))
  .catch((e) => { console.error('Não consegui preparar o banco de dados:', e.message); process.exit(1); });
