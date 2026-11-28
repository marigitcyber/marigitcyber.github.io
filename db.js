// Camada de dados. Com DATABASE_URL usa Postgres (dados permanentes).
// Sem DATABASE_URL usa a memória: tudo funciona, mas some quando o servidor reinicia.

function memoryStore() {
  let nid = 1, gid = 1;
  const users = new Map(), byName = new Map(), byEmail = new Map(), sessions = new Map(), pending = new Map();
  const reqs = new Set(), fr = new Set(), members = new Set(), bans = new Set();
  const groups = [], msgs = [];
  const pub = (id) => users.get(id);
  return {
    kind: 'memória (os dados somem quando o servidor reinicia)',
    persistent: false,
    async init() {},
    async createUser({ username, email, displayName, passHash }) {
      if (byName.has(username) || (email && byEmail.has(email))) return null;
      const u = { id: nid++, username, email, display_name: displayName, pass_hash: passHash, photo: '', bio: '' };
      users.set(u.id, u); byName.set(username, u); if (email) byEmail.set(email, u);
      return u;
    },
    async userByName(n) { return byName.get(n) || null; },
    async userByEmail(e) { return byEmail.get(e) || null; },
    async savePending(p) { pending.set(p.email, { ...p, attempts: 0 }); },
    async getPending(email) { return pending.get(email) || null; },
    async bumpAttempts(email) { const p = pending.get(email); if (!p) return 99; return ++p.attempts; },
    async deletePending(email) { pending.delete(email); },
    async groupMembers(groupId) { return [...members].filter((k) => k.startsWith(groupId + ':')).map((k) => users.get(+k.split(':')[1])); },
    async userById(id) { return users.get(id) || null; },
    async updateProfile(id, { displayName, photo, bio }) {
      const u = users.get(id);
      if (u) Object.assign(u, { display_name: displayName, photo, bio });
    },
    async createSession(userId, hash, expires) { sessions.set(hash, { userId, expires }); },
    async sessionUser(hash) { const s = sessions.get(hash); return s && s.expires > Date.now() ? s.userId : null; },
    async deleteSession(hash) { sessions.delete(hash); },
    async friends(id) { return [...fr].filter((k) => k.startsWith(id + ':')).map((k) => pub(+k.split(':')[1])); },
    async requests(id) { return [...reqs].filter((k) => k.endsWith(':' + id)).map((k) => pub(+k.split(':')[0])); },
    async addRequest(from, to) {
      if (from === to) return 'self';
      if (fr.has(`${from}:${to}`)) return 'already';
      if (reqs.has(`${to}:${from}`)) {
        reqs.delete(`${to}:${from}`); fr.add(`${from}:${to}`); fr.add(`${to}:${from}`);
        return 'accepted';
      }
      reqs.add(`${from}:${to}`);
      return 'sent';
    },
    async acceptRequest(me, from) {
      if (reqs.delete(`${from}:${me}`)) { fr.add(`${me}:${from}`); fr.add(`${from}:${me}`); }
    },
    async declineRequest(me, from) { reqs.delete(`${from}:${me}`); },
    async removeFriend(a, b) { fr.delete(`${a}:${b}`); fr.delete(`${b}:${a}`); },
    async createGroup(ownerId, name, code) {
      const g = { id: gid++, name, code, owner_id: ownerId };
      groups.push(g); members.add(`${g.id}:${ownerId}`);
      return g;
    },
    async groupByCode(code) { return groups.find((g) => g.code === code) || null; },
    async groups(userId) { return groups.filter((g) => members.has(`${g.id}:${userId}`)); },
    async addMember(groupId, userId) { members.add(`${groupId}:${userId}`); },
    async removeMember(groupId, userId) { members.delete(`${groupId}:${userId}`); },
    async groupMessages(groupId, limit) {
      return msgs.filter((m) => m.group_id === groupId).slice(-limit)
        .map((m) => ({ user_id: m.user_id, name: users.get(m.user_id).display_name, username: users.get(m.user_id).username, text: m.text, ts: m.ts }));
    },
    async addGroupMessage(groupId, userId, text) { msgs.push({ group_id: groupId, user_id: userId, text, ts: Date.now() }); },
    async addBan(room, userId) { bans.add(`${room}|${userId}`); },
    async isBanned(room, userId) { return bans.has(`${room}|${userId}`); },
  };
}

function pgStore(url) {
  const { Pool } = require('pg');
  let conn = url, ssl = { rejectUnauthorized: false };
  try {
    const u = new URL(url);
    if (['localhost', '127.0.0.1'].includes(u.hostname)) ssl = false;
    u.searchParams.delete('sslmode'); // o ssl é definido abaixo
    conn = u.toString();
  } catch {}
  const pool = new Pool({ connectionString: conn, ssl, max: 5 });
  pool.on('error', (e) => console.error('Erro no banco:', e.message));
  const q = (text, params) => pool.query(text, params);
  return {
    kind: 'Postgres (dados permanentes)',
    persistent: true,
    async init() {
      await q(`CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY, username TEXT UNIQUE NOT NULL, display_name TEXT NOT NULL,
        pass_hash TEXT NOT NULL, photo TEXT NOT NULL DEFAULT '', bio TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
      await q('ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT');
      await q('CREATE UNIQUE INDEX IF NOT EXISTS users_email_idx ON users (lower(email))');
      await q(`CREATE TABLE IF NOT EXISTS pending_signups (
        email TEXT PRIMARY KEY, username TEXT NOT NULL, display_name TEXT NOT NULL, pass_hash TEXT NOT NULL,
        code_hash TEXT NOT NULL, expires_at TIMESTAMPTZ NOT NULL, attempts INT NOT NULL DEFAULT 0)`);
      await q(`CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at TIMESTAMPTZ NOT NULL)`);
      await q(`CREATE TABLE IF NOT EXISTS friend_requests (
        from_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        to_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY (from_id, to_id))`);
      await q(`CREATE TABLE IF NOT EXISTS friends (
        user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        friend_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY (user_id, friend_id))`);
      await q(`CREATE TABLE IF NOT EXISTS chat_groups (
        id SERIAL PRIMARY KEY, name TEXT NOT NULL, code TEXT UNIQUE NOT NULL,
        owner_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE)`);
      await q(`CREATE TABLE IF NOT EXISTS group_members (
        group_id INT NOT NULL REFERENCES chat_groups(id) ON DELETE CASCADE,
        user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY (group_id, user_id))`);
      await q(`CREATE TABLE IF NOT EXISTS group_messages (
        id SERIAL PRIMARY KEY, group_id INT NOT NULL REFERENCES chat_groups(id) ON DELETE CASCADE,
        user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, text TEXT NOT NULL,
        ts TIMESTAMPTZ NOT NULL DEFAULT now())`);
      await q(`CREATE TABLE IF NOT EXISTS room_bans (
        room TEXT NOT NULL, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        PRIMARY KEY (room, user_id))`);
      await q('DELETE FROM sessions WHERE expires_at < now()');
    },
    async createUser({ username, email, displayName, passHash }) {
      const r = await q('INSERT INTO users (username, email, display_name, pass_hash) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING RETURNING *', [username, email, displayName, passHash]);
      return r.rows[0] || null;
    },
    async userByEmail(e) { return (await q('SELECT * FROM users WHERE lower(email) = $1', [e])).rows[0] || null; },
    async savePending(p) {
      await q(`INSERT INTO pending_signups (email, username, display_name, pass_hash, code_hash, expires_at, attempts)
        VALUES ($1, $2, $3, $4, $5, $6, 0)
        ON CONFLICT (email) DO UPDATE SET username = EXCLUDED.username, display_name = EXCLUDED.display_name,
        pass_hash = EXCLUDED.pass_hash, code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at, attempts = 0`,
        [p.email, p.username, p.displayName, p.passHash, p.codeHash, new Date(p.expires)]);
    },
    async getPending(email) {
      const r = (await q('SELECT * FROM pending_signups WHERE email = $1', [email])).rows[0];
      return r ? { email: r.email, username: r.username, displayName: r.display_name, passHash: r.pass_hash, codeHash: r.code_hash, expires: new Date(r.expires_at).getTime(), attempts: r.attempts } : null;
    },
    async bumpAttempts(email) {
      const r = await q('UPDATE pending_signups SET attempts = attempts + 1 WHERE email = $1 RETURNING attempts', [email]);
      return r.rows[0] ? r.rows[0].attempts : 99;
    },
    async deletePending(email) { await q('DELETE FROM pending_signups WHERE email = $1', [email]); },
    async groupMembers(groupId) {
      return (await q('SELECT u.id, u.username, u.display_name, u.photo FROM group_members m JOIN users u ON u.id = m.user_id WHERE m.group_id = $1 ORDER BY u.display_name', [groupId])).rows;
    },
    async userByName(n) { return (await q('SELECT * FROM users WHERE username = $1', [n])).rows[0] || null; },
    async userById(id) { return (await q('SELECT * FROM users WHERE id = $1', [id])).rows[0] || null; },
    async updateProfile(id, { displayName, photo, bio }) {
      await q('UPDATE users SET display_name = $2, photo = $3, bio = $4 WHERE id = $1', [id, displayName, photo, bio]);
    },
    async createSession(userId, hash, expires) {
      await q('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)', [hash, userId, new Date(expires)]);
    },
    async sessionUser(hash) {
      const r = await q('SELECT user_id FROM sessions WHERE token_hash = $1 AND expires_at > now()', [hash]);
      return r.rows[0] ? r.rows[0].user_id : null;
    },
    async deleteSession(hash) { await q('DELETE FROM sessions WHERE token_hash = $1', [hash]); },
    async friends(id) {
      return (await q('SELECT u.id, u.username, u.display_name, u.photo FROM friends f JOIN users u ON u.id = f.friend_id WHERE f.user_id = $1 ORDER BY u.display_name', [id])).rows;
    },
    async requests(id) {
      return (await q('SELECT u.id, u.username, u.display_name, u.photo FROM friend_requests r JOIN users u ON u.id = r.from_id WHERE r.to_id = $1', [id])).rows;
    },
    async addRequest(from, to) {
      if (from === to) return 'self';
      if ((await q('SELECT 1 FROM friends WHERE user_id = $1 AND friend_id = $2', [from, to])).rowCount) return 'already';
      if ((await q('SELECT 1 FROM friend_requests WHERE from_id = $1 AND to_id = $2', [to, from])).rowCount) {
        await q('DELETE FROM friend_requests WHERE from_id = $1 AND to_id = $2', [to, from]);
        await q('INSERT INTO friends (user_id, friend_id) VALUES ($1, $2), ($2, $1) ON CONFLICT DO NOTHING', [from, to]);
        return 'accepted';
      }
      await q('INSERT INTO friend_requests (from_id, to_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [from, to]);
      return 'sent';
    },
    async acceptRequest(me, from) {
      const r = await q('DELETE FROM friend_requests WHERE from_id = $1 AND to_id = $2', [from, me]);
      if (r.rowCount) await q('INSERT INTO friends (user_id, friend_id) VALUES ($1, $2), ($2, $1) ON CONFLICT DO NOTHING', [me, from]);
    },
    async declineRequest(me, from) { await q('DELETE FROM friend_requests WHERE from_id = $1 AND to_id = $2', [from, me]); },
    async removeFriend(a, b) {
      await q('DELETE FROM friends WHERE (user_id = $1 AND friend_id = $2) OR (user_id = $2 AND friend_id = $1)', [a, b]);
    },
    async createGroup(ownerId, name, code) {
      const g = (await q('INSERT INTO chat_groups (name, code, owner_id) VALUES ($1, $2, $3) RETURNING *', [name, code, ownerId])).rows[0];
      await q('INSERT INTO group_members (group_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [g.id, ownerId]);
      return g;
    },
    async groupByCode(code) { return (await q('SELECT * FROM chat_groups WHERE code = $1', [code])).rows[0] || null; },
    async groups(userId) {
      return (await q('SELECT g.id, g.name, g.code, g.owner_id FROM chat_groups g JOIN group_members m ON m.group_id = g.id WHERE m.user_id = $1 ORDER BY g.name', [userId])).rows;
    },
    async addMember(groupId, userId) { await q('INSERT INTO group_members (group_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [groupId, userId]); },
    async removeMember(groupId, userId) { await q('DELETE FROM group_members WHERE group_id = $1 AND user_id = $2', [groupId, userId]); },
    async groupMessages(groupId, limit) {
      const r = await q('SELECT m.user_id, u.display_name AS name, u.username, m.text, (EXTRACT(EPOCH FROM m.ts) * 1000)::bigint AS ts FROM group_messages m JOIN users u ON u.id = m.user_id WHERE m.group_id = $1 ORDER BY m.id DESC LIMIT $2', [groupId, limit]);
      return r.rows.reverse().map((m) => ({ ...m, ts: Number(m.ts) }));
    },
    async addGroupMessage(groupId, userId, text) { await q('INSERT INTO group_messages (group_id, user_id, text) VALUES ($1, $2, $3)', [groupId, userId, text]); },
    async addBan(room, userId) { await q('INSERT INTO room_bans (room, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [room, userId]); },
    async isBanned(room, userId) { return (await q('SELECT 1 FROM room_bans WHERE room = $1 AND user_id = $2', [room, userId])).rowCount > 0; },
  };
}

module.exports = (url) => (url ? pgStore(url) : memoryStore());
