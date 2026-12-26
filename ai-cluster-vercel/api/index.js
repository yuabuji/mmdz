#!/usr/bin/env node
/**
 * AI Cluster Dispatch Server — 企业级 AI 集群调度服务器
 * Zero-dependency Node.js (>=18). Single file.
 *
 * Features:
 *  - Worker registry + heartbeat + quota/status reporting
 *  - Bidirectional messaging (admin <-> worker), inbox + read receipts
 *  - Task queue with capability matching, auto-claim, state machine
 *  - SSE realtime push (GET /api/stream) — chosen over WebSocket:
 *    zero-dependency, auto-reconnects via EventSource, proxy-friendly,
 *    and sufficient for one-way server->worker push (replies go via REST).
 *  - Webhook callback (WeCom-style): POST to worker callbackUrl on new
 *    instruction/task.
 *  - Auth: ADMIN_TOKEN env for admin; per-worker random Bearer token.
 *  - Persistence: data.json with debounced writes.
 *
 * Env:
 *  PORT         listen port (default 3000, Render sets this)
 *  ADMIN_TOKEN  admin bearer token (REQUIRED in production; if unset a
 *               random one is generated and printed at boot — dev only)
 *  DATA_FILE    path to data.json (default ./data.json next to server.js)
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const DATA_FILE = process.env.DATA_FILE || '/tmp/ai-cluster-data.json';
let ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
if (!ADMIN_TOKEN) {
  ADMIN_TOKEN = crypto.randomBytes(24).toString('hex');
  console.warn('[warn] ADMIN_TOKEN not set; generated dev token:', ADMIN_TOKEN);
}

// ---------- persistence ----------
const GROUPS = { video:'视频组', image:'图像组', script:'剧本拆解文案组', group4:'待定', group5:'待定' };
let db = { workers: {}, messages: [], tasks: [], groups: {} };
try {
  if (fs.existsSync(DATA_FILE)) db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
} catch (e) { console.error('[data] load failed, starting empty:', e.message); }
db.workers = db.workers || {}; db.messages = db.messages || []; db.tasks = db.tasks || []; db.groups = db.groups || {};
for (const g of Object.keys(GROUPS)) db.groups[g] = db.groups[g] || { managerId: null };
const roleOf = w => !w ? 'gm' : (db.groups[w.group] && db.groups[w.group].managerId === w.workerId ? 'manager' : 'member');
const managerOf = g => db.groups[g] ? db.workers[db.groups[g].managerId] : null;

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const tmp = DATA_FILE + '.tmp';
    fs.writeFile(tmp, JSON.stringify(db, null, 2), err => {
      if (err) return console.error('[data] save failed:', err.message);
      fs.rename(tmp, DATA_FILE, err2 => { if (err2) console.error('[data] rename failed:', err2.message); });
    });
  }, 300);
}

// ---------- helpers ----------
const id = p => p + '_' + crypto.randomBytes(8).toString('hex');
const now = () => new Date().toISOString();
const MSG_TYPES = ['instruction', 'progress', 'question', 'result', 'chat'];

function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let buf = ''; let size = 0;
    req.on('data', c => { size += c.length; if (size > 2e6) { reject(new Error('body too large')); req.destroy(); } buf += c; });
    req.on('end', () => {
      if (!buf) return resolve({});
      try { resolve(JSON.parse(buf)); } catch { reject(new Error('invalid JSON')); }
    });
    req.on('error', reject);
  });
}
// Returns {role:'admin'} | {role:'worker', worker} | null
function auth(req, url) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : (url.searchParams.get('token') || '');
  if (!token) return null;
  if (token === ADMIN_TOKEN) return { role: 'admin' };
  for (const w of Object.values(db.workers)) if (w.token === token) return { role: 'worker', worker: w };
  return null;
}
const publicWorker = w => ({
  workerId: w.workerId, name: w.name, type: w.type, capabilities: w.capabilities,
  group: w.group || null, groupName: GROUPS[w.group] || null, role: roleOf(w),
  status: w.status, quota: w.quota, currentTask: w.currentTask || null,
  online: Date.now() - new Date(w.lastHeartbeat).getTime() < 90000,
  registeredAt: w.registeredAt, lastHeartbeat: w.lastHeartbeat,
});

// ---------- SSE push ----------
const sseClients = new Map(); // workerId|'admin' -> Set<res>
function sseAdd(key, res) {
  if (!sseClients.has(key)) sseClients.set(key, new Set());
  sseClients.get(key).add(res);
  res.on('close', () => { const s = sseClients.get(key); if (s) s.delete(res); });
}
function push(key, event, data) {
  const s = sseClients.get(key); if (!s) return;
  const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of s) { try { res.write(frame); } catch {} }
}
// Webhook (WeCom-style callback)
function webhook(worker, event, data) {
  if (!worker || !worker.callbackUrl) return;
  try {
    const u = new URL(worker.callbackUrl);
    const body = JSON.stringify({ event, data, ts: now() });
    const lib = u.protocol === 'https:' ? require('https') : http;
    const r = lib.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), 'X-Cluster-Event': event }, timeout: 5000 },
      resp => { resp.resume(); });
    r.on('error', e => console.warn('[webhook]', worker.workerId, e.message));
    r.on('timeout', () => r.destroy());
    r.end(body);
  } catch (e) { console.warn('[webhook] bad url', worker.workerId, e.message); }
}
function notifyWorker(workerId, event, data) {
  push(workerId, event, data);
  webhook(db.workers[workerId], event, data);
}

// ---------- domain ops ----------
function createMessage(from, to, type, content, taskId) {
  const msg = { id: id('msg'), from, to, type, content, taskId: taskId || null, read: false, createdAt: now() };
  db.messages.push(msg); save();
  push('admin', 'message', msg); // GM sees all
  if (to !== 'admin') notifyWorker(to, 'message', msg);
  // manager sees own group traffic
  const parties = [db.workers[from], db.workers[to]].filter(Boolean);
  for (const w of parties) {
    const mgr = managerOf(w.group);
    if (mgr && mgr.workerId !== to && mgr.workerId !== from) push(mgr.workerId, 'message', msg);
  }
  return msg;
}
function createTask({ title, detail, assigneeId, capability, priority }) {
  const task = {
    id: id('task'), title, detail: detail || '', assigneeId: assigneeId || null,
    capability: capability || null, priority: priority || 'normal',
    status: 'pending', claimedBy: null, progress: null, result: null, error: null,
    createdAt: now(), updatedAt: now(),
  };
  db.tasks.push(task); save();
  if (assigneeId) notifyWorker(assigneeId, 'task', task);
  else for (const w of Object.values(db.workers))
    if (!capability || (w.capabilities || []).includes(capability)) notifyWorker(w.workerId, 'task', task);
  return task;
}

// ---------- routes ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  const method = req.method;
  try {
    // health + status page (no auth)
    if (p === '/healthz') return send(res, 200, { ok: true, ts: now() });
    if (p === '/' && method === 'GET') {
      const workers = Object.values(db.workers);
      const online = workers.filter(w => Date.now() - new Date(w.lastHeartbeat).getTime() < 90000).length;
      const byStatus = {};
      for (const t of db.tasks) byStatus[t.status] = (byStatus[t.status] || 0) + 1;
      const rows = workers.map(w => { const pw = publicWorker(w);
        return `<tr><td>${pw.workerId}</td><td>${escapeHtml(pw.name)}</td><td>${escapeHtml(pw.type)}</td><td>${pw.online ? '🟢 online' : '⚪ offline'}</td><td>${escapeHtml(pw.status || '-')}</td><td>${escapeHtml((pw.capabilities || []).join(', '))}</td></tr>`; }).join('');
      const html = `<!doctype html><meta charset="utf-8"><title>AI Cluster</title>
<style>body{font-family:system-ui;background:#0f1115;color:#e6e6e6;padding:24px}table{border-collapse:collapse}td,th{border:1px solid #333;padding:6px 10px}.card{display:inline-block;background:#1a1d24;border-radius:12px;padding:16px 22px;margin-right:12px}.num{font-size:32px;font-weight:700}</style>
<h1>🤖 AI Cluster Dispatch</h1>
<div class="card"><div class="num">${workers.length}</div>Workers (${online} online)</div>
<div class="card"><div class="num">${db.tasks.length}</div>Tasks ${escapeHtml(JSON.stringify(byStatus))}</div>
<div class="card"><div class="num">${db.messages.length}</div>Messages</div>
<h2>Workers</h2><table><tr><th>ID</th><th>Name</th><th>Type</th><th>Presence</th><th>Status</th><th>Capabilities</th></tr>${rows || '<tr><td colspan=6>none</td></tr>'}</table>
<p>API docs: see README.md · Health: <a href="/healthz" style="color:#7ab">/healthz</a></p>`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(html);
    }

    // worker registration (no auth — returns token; gate by network/admin review in prod)
    if (p === '/api/workers/register' && method === 'POST') {
      const b = await readBody(req);
      if (!b.name) return send(res, 400, { error: 'name required' });
      const worker = {
        workerId: id('w'), token: crypto.randomBytes(24).toString('hex'),
        name: String(b.name), type: b.type || 'generic',
        capabilities: Array.isArray(b.capabilities) ? b.capabilities : [],
        callbackUrl: b.callbackUrl || null,
        group: GROUPS[b.group] ? b.group : null,
        status: 'idle', quota: b.quota || null, currentTask: null,
        registeredAt: now(), lastHeartbeat: now(),
      };
      db.workers[worker.workerId] = worker; save();
      push('admin', 'worker_registered', publicWorker(worker));
      return send(res, 201, { workerId: worker.workerId, token: worker.token, group: worker.group, role: 'member' });
    }

    // everything below requires auth
    const a = auth(req, url);
    if (!a) return send(res, 401, { error: 'unauthorized' });
    const isAdmin = a.role === 'admin';
    const me = isAdmin ? 'admin' : a.worker.workerId;


    // browser-friendly GET endpoints (for agents that can open URLs but not curl)
    if (p === '/api/ping' && method === 'GET') {
      if (isAdmin) return send(res, 403, { error: 'worker token required' });
      a.worker.lastHeartbeat = now(); if (url.searchParams.get('status')) a.worker.status = url.searchParams.get('status'); save();
      const msgs = db.messages.filter(m => m.to === me && !m.read);
      return send(res, 200, { ok: true, worker: publicWorker(a.worker), unread: msgs });
    }

    if (p === '/api/wait' && method === 'GET') {
      if (isAdmin) return send(res, 403, { error: 'worker token required' });
      a.worker.lastHeartbeat = now(); save();
      const deadline = Date.now() + 25000;
      const check = () => {
        const msgs = db.messages.filter(m => m.to === me && !m.read);
        if (msgs.length || Date.now() > deadline) {
          a.worker.lastHeartbeat = now(); save();
          return send(res, 200, { ok: true, unread: msgs, ts: now() });
        }
        setTimeout(check, 1000);
      };
      return check();
    }
    if (p === '/api/reply' && method === 'GET') {
      const content = url.searchParams.get('content') || '';
      if (!content) return send(res, 400, { error: 'content required' });
      const type = MSG_TYPES.includes(url.searchParams.get('type')) ? url.searchParams.get('type') : 'progress';
      const msg = { id: id('msg'), from: me, to: 'admin', type, content, taskId: null, read: false, createdAt: now() };
      db.messages.push(msg); save(); push('admin', 'message', msg);
      return send(res, 201, { ok: true, message: msg });
    }
    if (p === '/api/workers/heartbeat' && method === 'POST') {
      if (isAdmin) return send(res, 403, { error: 'worker token required' });
      const b = await readBody(req);
      if (b.status) a.worker.status = b.status;
      if (b.quota !== undefined) a.worker.quota = b.quota;
      if (b.currentTask !== undefined) a.worker.currentTask = b.currentTask;
      a.worker.lastHeartbeat = now(); save();
      return send(res, 200, { ok: true, worker: publicWorker(a.worker) });
    }
    if (p === '/api/workers' && method === 'GET') {
      if (!isAdmin) return send(res, 403, { error: 'admin only' });
      return send(res, 200, { workers: Object.values(db.workers).map(publicWorker) });
    }

    // groups & permissions
    const myRole = isAdmin ? 'gm' : roleOf(a.worker);
    if (p === '/api/groups' && method === 'GET') {
      return send(res, 200, { groups: Object.entries(GROUPS).map(([key, name]) => ({
        key, name, manager: db.groups[key].managerId ? publicWorker(db.workers[db.groups[key].managerId]) : null,
        members: Object.values(db.workers).filter(w => w.group === key).map(publicWorker),
      })) });
    }
    const mgrMatch = p.match(/^\/api\/groups\/([^/]+)\/manager$/);
    if (mgrMatch && method === 'POST') {
      if (!isAdmin) return send(res, 403, { error: 'GM only' });
      const g = mgrMatch[1];
      if (!GROUPS[g]) return send(res, 400, { error: 'unknown group' });
      const b = await readBody(req);
      if (b.workerId === null || b.workerId === undefined) {
        db.groups[g].managerId = null; save();
        return send(res, 200, { ok: true, group: g, manager: null });
      }
      const w = db.workers[b.workerId];
      if (!w) return send(res, 400, { error: 'unknown workerId' });
      // one person one post: vacate other manager seats, replace incumbent
      for (const k of Object.keys(GROUPS)) if (db.groups[k].managerId === w.workerId) db.groups[k].managerId = null;
      w.group = g; db.groups[g].managerId = w.workerId; save();
      notifyWorker(w.workerId, 'role', { role: 'manager', group: g });
      return send(res, 200, { ok: true, group: g, manager: publicWorker(w) });
    }
    const grpMatch = p.match(/^\/api\/workers\/([^/]+)\/group$/);
    if (grpMatch && method === 'POST') {
      if (!isAdmin) return send(res, 403, { error: 'GM only' });
      const w = db.workers[grpMatch[1]];
      if (!w) return send(res, 404, { error: 'worker not found' });
      const b = await readBody(req);
      if (b.group !== null && !GROUPS[b.group]) return send(res, 400, { error: 'unknown group' });
      for (const k of Object.keys(GROUPS)) if (db.groups[k].managerId === w.workerId && k !== b.group) db.groups[k].managerId = null;
      w.group = b.group; save();
      return send(res, 200, { ok: true, worker: publicWorker(w) });
    }
    // can sender (auth a) send msg type to target worker/'admin'? returns error string or null
    function permCheck(type, to) {
      if (isAdmin) return null; // GM -> anyone
      const target = to === 'admin' ? null : db.workers[to];
      if (type === 'instruction') {
        if (myRole !== 'manager') return 'members cannot send instruction';
        if (!target || target.group !== a.worker.group) return 'manager can only instruct own group members';
        return null;
      }
      if (['progress', 'question', 'result'].includes(type)) {
        if (to === 'admin') return null; // report up to GM
        if (myRole === 'member') {
          const mgr = managerOf(a.worker.group);
          if (mgr && mgr.workerId === to) return null;
          return 'member reports to own manager or GM';
        }
        return 'manager reports to GM';
      }
      // chat
      if (to === 'admin') return null;
      if (target && target.group && target.group === a.worker.group) return null;
      if (myRole === 'manager' && target && roleOf(target) === 'manager') return null;
      return 'cross-group chat: managers and GM only';
    }

    // messages
    if (p === '/api/messages' && method === 'POST') {
      const b = await readBody(req);
      const type = b.type || 'chat';
      if (!MSG_TYPES.includes(type)) return send(res, 400, { error: 'type must be ' + MSG_TYPES.join('|') });
      if (!b.content) return send(res, 400, { error: 'content required' });
      let to = b.to;
      if (isAdmin) {
        if (!to || !db.workers[to]) return send(res, 400, { error: 'to must be a valid workerId' });
      } else {
        to = 'admin'; // workers reply to admin (peer-to-peer: pass explicit workerId)
        if (b.to && b.to !== 'admin') { if (!db.workers[b.to]) return send(res, 400, { error: 'unknown worker' }); to = b.to; }
      }
      const permErr = permCheck(type, to);
      if (permErr) return send(res, 403, { error: permErr });
      return send(res, 201, { message: createMessage(me, to, type, b.content, b.taskId) });
    }
    if (p === '/api/messages/inbox' && method === 'GET') {
      const unreadOnly = url.searchParams.get('unread') !== '0';
      const list = db.messages.filter(m => m.to === me && (!unreadOnly || !m.read));
      return send(res, 200, { messages: list });
    }
    const readMatch = p.match(/^\/api\/messages\/([^/]+)\/read$/);
    if (readMatch && method === 'POST') {
      const msg = db.messages.find(m => m.id === readMatch[1]);
      if (!msg) return send(res, 404, { error: 'message not found' });
      if (msg.to !== me) return send(res, 403, { error: 'not your message' });
      msg.read = true; save();
      return send(res, 200, { ok: true, message: msg });
    }

    // tasks
    if (p === '/api/tasks' && method === 'POST') {
      const b = await readBody(req);
      if (!b.title) return send(res, 400, { error: 'title required' });
      if (b.assigneeId && !db.workers[b.assigneeId]) return send(res, 400, { error: 'unknown assigneeId' });
      if (!isAdmin) {
        if (myRole !== 'manager') return send(res, 403, { error: 'members cannot assign tasks' });
        if (!b.assigneeId || db.workers[b.assigneeId].group !== a.worker.group)
          return send(res, 403, { error: 'manager can only assign own group members' });
      }
      const task = createTask(b); task.createdBy = me; save();
      return send(res, 201, { task });
    }
    if (p === '/api/tasks' && method === 'GET') {
      const list = isAdmin ? db.tasks : db.tasks.filter(t => t.assigneeId === me || t.claimedBy === me);
      return send(res, 200, { tasks: list });
    }
    if (p === '/api/tasks/next' && method === 'GET') {
      if (isAdmin) return send(res, 403, { error: 'worker token required' });
      const prio = { high: 0, normal: 1, low: 2 };
      const candidates = db.tasks.filter(t => t.status === 'pending' &&
        (t.assigneeId === me || (!t.assigneeId && (!t.capability || (a.worker.capabilities || []).includes(t.capability)))));
      candidates.sort((x, y) => (prio[x.priority] ?? 1) - (prio[y.priority] ?? 1) || x.createdAt.localeCompare(y.createdAt));
      const task = candidates[0];
      if (!task) return send(res, 200, { task: null });
      task.status = 'claimed'; task.claimedBy = me; task.updatedAt = now();
      a.worker.status = 'busy'; a.worker.currentTask = task.id; save();
      push('admin', 'task_claimed', task);
      return send(res, 200, { task });
    }
    const reportMatch = p.match(/^\/api\/tasks\/([^/]+)\/report$/);
    if (reportMatch && method === 'POST') {
      if (isAdmin) return send(res, 403, { error: 'worker token required' });
      const task = db.tasks.find(t => t.id === reportMatch[1]);
      if (!task) return send(res, 404, { error: 'task not found' });
      if (task.claimedBy !== me) return send(res, 403, { error: 'not claimed by you' });
      const b = await readBody(req);
      const st = b.status; // running|done|failed (+progress text)
      if (st && !['running', 'done', 'failed'].includes(st)) return send(res, 400, { error: 'status must be running|done|failed' });
      if (st) task.status = st;
      if (b.progress !== undefined) task.progress = b.progress;
      if (b.result !== undefined) task.result = b.result;
      if (b.error !== undefined) task.error = b.error;
      task.updatedAt = now();
      if (st === 'done' || st === 'failed') { a.worker.status = 'idle'; a.worker.currentTask = null; }
      save();
      push('admin', 'task_report', task);
      if (task.createdBy && task.createdBy !== 'admin') notifyWorker(task.createdBy, 'task_report', task);
      createMessage(me, 'admin', st === 'done' ? 'result' : 'progress',
        b.progress || b.result || b.error || `task ${task.id} -> ${task.status}`, task.id);
      return send(res, 200, { ok: true, task });
    }

    // SSE stream
    if (p === '/api/stream' && method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      res.write(`event: hello\ndata: ${JSON.stringify({ you: me, ts: now() })}\n\n`);
      sseAdd(me, res);
      const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch {} }, 25000);
      res.on('close', () => clearInterval(ping));
      return;
    }

    return send(res, 404, { error: 'not found' });
  } catch (e) {
    return send(res, 400, { error: e.message });
  }
});
function escapeHtml(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

if (require.main === module) server.listen(PORT, () => console.log(`AI Cluster dispatch server on :${PORT}`));
module.exports = server;
