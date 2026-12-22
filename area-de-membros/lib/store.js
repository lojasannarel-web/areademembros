// Camada de dados da área de membros.
// Com SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY: banco e arquivos no Supabase.
// Sem essas variáveis: fallback local em JSON (data/db.json) e uploads/ para teste.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const BUCKET = process.env.SUPABASE_BUCKET || 'area-membros';

function newId() { return crypto.randomUUID(); }

const SEED_MODULES = [
  { title: 'Destrava 21', description: 'Suas 21 manhãs de pilates em pé na parede, com versículo e oração curta.', cover: '/kit.png', level: 1, order: 1 },
  { title: 'Biblioteca de Movimentos na Parede', description: 'Cada exercício passo a passo, com adaptação para joelho e coluna.', cover: '', level: 1, order: 2 },
  { title: 'Manhãs com Deus', description: 'Um versículo e uma oração curta para cada manhã.', cover: '', level: 1, order: 3 },
  { title: 'Aperta o Play e SOS Joelho e Coluna', description: 'Áudios guiando cada exercício e fichas para os dias mais travados.', cover: '', level: 2, order: 4 },
  { title: 'Pacote Completo', description: 'Destrava Coluna em 30 Dias, Pernas Firmes, Barriga Leve e os presentes devocionais.', cover: '', level: 3, order: 5 }
];

// ---------- Supabase (PostgREST + Storage REST, service role só no servidor) ----------
class SupabaseStore {
  constructor(url, serviceKey) {
    this.base = url.replace(/\/$/, '');
    this.key = serviceKey;
    this.mode = 'supabase';
  }
  async rest(method, pathname, body, extraHeaders) {
    const res = await fetch(this.base + pathname, {
      method,
      headers: {
        apikey: this.key,
        Authorization: 'Bearer ' + this.key,
        'Content-Type': 'application/json',
        ...(extraHeaders || {})
      },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (!res.ok) throw new Error('Supabase ' + res.status + ': ' + (typeof data === 'string' ? data : JSON.stringify(data)));
    return data;
  }
  table(name) { return '/rest/v1/' + name; }

  userFromRow(r) {
    return r && { id: r.id, name: r.name, email: r.email, password: r.password_hash, role: r.role, level: r.level, blocked: r.blocked, phone: r.phone || '', createdAt: r.created_at, caktoAccessMask: r.cakto_access_mask ?? null, legacyLevel: r.legacy_level ?? null };
  }
  userToRow(u) {
    return { id: u.id, name: u.name, email: u.email, password_hash: u.password, role: u.role, level: u.level, blocked: !!u.blocked, phone: u.phone || '' };
  }
  moduleFromRow(r) { return { id: r.id, title: r.title, description: r.description || '', cover: r.cover || '', level: r.level, order: r.sort_order }; }
  lessonFromRow(r) { return { id: r.id, moduleId: r.module_id, title: r.title, description: r.description || '', videoUrl: r.video_url || '', fileUrl: r.file_url || '', fileName: r.file_name || '', order: r.sort_order }; }

  async getUserByEmail(email) {
    const rows = await this.rest('GET', this.table('app_users') + '?email=eq.' + encodeURIComponent(email) + '&select=*&limit=1');
    return this.userFromRow(rows[0]);
  }
  async getUserById(id) {
    const rows = await this.rest('GET', this.table('app_users') + '?id=eq.' + encodeURIComponent(id) + '&select=*&limit=1');
    return this.userFromRow(rows[0]);
  }
  async createUser(u) {
    const rows = await this.rest('POST', this.table('app_users'), this.userToRow(u), { Prefer: 'return=representation' });
    return this.userFromRow(rows[0]);
  }
  async updateUser(id, fields) {
    const row = {};
    if (fields.name !== undefined) row.name = fields.name;
    if (fields.password !== undefined) row.password_hash = fields.password;
    if (fields.level !== undefined) row.level = fields.level;
    if (fields.blocked !== undefined) row.blocked = fields.blocked;
    if (fields.phone !== undefined) row.phone = fields.phone;
    if (fields.legacyLevel !== undefined) row.legacy_level = fields.legacyLevel;
    const rows = await this.rest('PATCH', this.table('app_users') + '?id=eq.' + encodeURIComponent(id), row, { Prefer: 'return=representation' });
    return this.userFromRow(rows[0]);
  }
  async listStudents() {
    const rows = await this.rest('GET', this.table('app_users') + '?role=eq.aluna&select=*&order=created_at.asc');
    return rows.map(r => this.userFromRow(r));
  }
  async createSession(tokenHash, userId, expiresAt) {
    await this.rest('POST', this.table('app_sessions'), { token_hash: tokenHash, user_id: userId, expires_at: expiresAt });
  }
  async getSessionUserId(tokenHash) {
    const rows = await this.rest('GET', this.table('app_sessions') + '?token_hash=eq.' + encodeURIComponent(tokenHash) + '&select=user_id,expires_at&limit=1');
    if (!rows[0]) return null;
    if (new Date(rows[0].expires_at) < new Date()) { await this.deleteSession(tokenHash); return null; }
    return rows[0].user_id;
  }
  async deleteSession(tokenHash) {
    await this.rest('DELETE', this.table('app_sessions') + '?token_hash=eq.' + encodeURIComponent(tokenHash));
  }
  async listModules() {
    const rows = await this.rest('GET', this.table('modules') + '?select=*&order=sort_order.asc');
    return rows.map(r => this.moduleFromRow(r));
  }
  async createModule(m) {
    const rows = await this.rest('POST', this.table('modules'),
      { id: m.id, title: m.title, description: m.description, cover: m.cover, level: m.level, sort_order: m.order },
      { Prefer: 'return=representation' });
    return this.moduleFromRow(rows[0]);
  }
  async updateModule(id, fields) {
    const row = {};
    if (fields.title !== undefined) row.title = fields.title;
    if (fields.description !== undefined) row.description = fields.description;
    if (fields.cover !== undefined) row.cover = fields.cover;
    if (fields.level !== undefined) row.level = fields.level;
    if (fields.order !== undefined) row.sort_order = fields.order;
    const rows = await this.rest('PATCH', this.table('modules') + '?id=eq.' + encodeURIComponent(id), row, { Prefer: 'return=representation' });
    return rows[0] ? this.moduleFromRow(rows[0]) : null;
  }
  async deleteModule(id) {
    await this.rest('DELETE', this.table('modules') + '?id=eq.' + encodeURIComponent(id));
  }
  async listLessons() {
    const rows = await this.rest('GET', this.table('lessons') + '?select=*&order=sort_order.asc');
    return rows.map(r => this.lessonFromRow(r));
  }
  async createLesson(l) {
    const rows = await this.rest('POST', this.table('lessons'),
      { id: l.id, module_id: l.moduleId, title: l.title, description: l.description, video_url: l.videoUrl, file_url: l.fileUrl, file_name: l.fileName, sort_order: l.order },
      { Prefer: 'return=representation' });
    return this.lessonFromRow(rows[0]);
  }
  async updateLesson(id, fields) {
    const row = {};
    if (fields.moduleId !== undefined) row.module_id = fields.moduleId;
    if (fields.title !== undefined) row.title = fields.title;
    if (fields.description !== undefined) row.description = fields.description;
    if (fields.videoUrl !== undefined) row.video_url = fields.videoUrl;
    if (fields.fileUrl !== undefined) row.file_url = fields.fileUrl;
    if (fields.fileName !== undefined) row.file_name = fields.fileName;
    if (fields.order !== undefined) row.sort_order = fields.order;
    const rows = await this.rest('PATCH', this.table('lessons') + '?id=eq.' + encodeURIComponent(id), row, { Prefer: 'return=representation' });
    return rows[0] ? this.lessonFromRow(rows[0]) : null;
  }
  async deleteLesson(id) {
    await this.rest('DELETE', this.table('lessons') + '?id=eq.' + encodeURIComponent(id));
  }
  async listOrders() {
    const rows = await this.rest('GET', this.table('cakto_orders') + '?select=email,product_level,status,amount,occurred_at&order=occurred_at.desc&limit=500');
    return rows.map(r => ({ email: r.email, level: r.product_level, status: r.status, amount: r.amount, occurredAt: r.occurred_at }));
  }
  async listProgress(userId) {
    const q = userId ? '?user_id=eq.' + encodeURIComponent(userId) + '&select=*' : '?select=*';
    const rows = await this.rest('GET', this.table('progress') + q);
    return rows.map(r => ({ userId: r.user_id, lessonId: r.lesson_id, at: r.done_at }));
  }
  async setProgress(userId, lessonId, done) {
    if (done) {
      await this.rest('POST', this.table('progress'), { user_id: userId, lesson_id: lessonId },
        { Prefer: 'resolution=merge-duplicates' });
    } else {
      await this.rest('DELETE', this.table('progress') + '?user_id=eq.' + encodeURIComponent(userId) + '&lesson_id=eq.' + encodeURIComponent(lessonId));
    }
  }
  // Storage: upload direto do navegador com URL assinada, leitura com link assinado.
  async createUploadUrl(objectPath) {
    const data = await this.rest('POST', '/storage/v1/object/upload/sign/' + BUCKET + '/' + objectPath, {});
    const signed = data.url || data.signedURL || data.signedUrl;
    if (!signed) throw new Error('Supabase Storage não retornou URL de upload.');
    return signed.startsWith('http') ? signed : this.base + '/storage/v1' + signed;
  }
  async signDownloadUrl(objectPath, expiresInSeconds) {
    const data = await this.rest('POST', '/storage/v1/object/sign/' + BUCKET + '/' + objectPath,
      { expiresIn: expiresInSeconds || 3600 });
    const signed = data.signedURL || data.signedUrl || data.url;
    if (!signed) return '';
    return signed.startsWith('http') ? signed : this.base + '/storage/v1' + signed;
  }
}

// ---------- Fallback local (teste sem Supabase) ----------
class LocalStore {
  constructor() {
    this.mode = 'local';
    this.dbFile = path.join(ROOT, 'data', 'db.json');
    this.uploadsDir = path.join(ROOT, 'uploads');
    fs.mkdirSync(path.join(ROOT, 'data'), { recursive: true });
    fs.mkdirSync(this.uploadsDir, { recursive: true });
    if (!fs.existsSync(this.dbFile)) {
      this.db = { users: [], sessions: [], modules: SEED_MODULES.map(m => ({ id: newId(), ...m })), lessons: [], progress: [] };
      this.save();
    } else {
      this.db = JSON.parse(fs.readFileSync(this.dbFile, 'utf8'));
      if (!this.db.sessions) this.db.sessions = [];
    }
  }
  save() { fs.writeFileSync(this.dbFile, JSON.stringify(this.db, null, 2)); }
  async getUserByEmail(email) { return this.db.users.find(u => u.email === email) || null; }
  async getUserById(id) { return this.db.users.find(u => u.id === id) || null; }
  async createUser(u) { this.db.users.push(u); this.save(); return u; }
  async updateUser(id, fields) {
    const u = this.db.users.find(x => x.id === id);
    if (!u) return null;
    Object.assign(u, fields); this.save(); return u;
  }
  async listStudents() { return this.db.users.filter(u => u.role === 'aluna'); }
  async createSession(tokenHash, userId, expiresAt) {
    this.db.sessions.push({ tokenHash, userId, expiresAt }); this.save();
  }
  async getSessionUserId(tokenHash) {
    const s = this.db.sessions.find(x => x.tokenHash === tokenHash);
    if (!s) return null;
    if (new Date(s.expiresAt) < new Date()) { await this.deleteSession(tokenHash); return null; }
    return s.userId;
  }
  async deleteSession(tokenHash) {
    this.db.sessions = this.db.sessions.filter(x => x.tokenHash !== tokenHash); this.save();
  }
  async listModules() { return [...this.db.modules].sort((a, b) => a.order - b.order); }
  async createModule(m) { this.db.modules.push(m); this.save(); return m; }
  async updateModule(id, fields) {
    const m = this.db.modules.find(x => x.id === id);
    if (!m) return null;
    Object.assign(m, fields); this.save(); return m;
  }
  async deleteModule(id) {
    this.db.modules = this.db.modules.filter(m => m.id !== id);
    this.db.lessons = this.db.lessons.filter(l => l.moduleId !== id);
    this.save();
  }
  async listLessons() { return [...this.db.lessons].sort((a, b) => a.order - b.order); }
  async createLesson(l) { this.db.lessons.push(l); this.save(); return l; }
  async updateLesson(id, fields) {
    const l = this.db.lessons.find(x => x.id === id);
    if (!l) return null;
    Object.assign(l, fields); this.save(); return l;
  }
  async deleteLesson(id) {
    this.db.lessons = this.db.lessons.filter(l => l.id !== id); this.save();
  }
  async listOrders() { return []; }
  async listProgress(userId) {
    return userId ? this.db.progress.filter(x => x.userId === userId) : this.db.progress;
  }
  async setProgress(userId, lessonId, done) {
    this.db.progress = this.db.progress.filter(x => !(x.userId === userId && x.lessonId === lessonId));
    if (done) this.db.progress.push({ userId, lessonId, at: new Date().toISOString() });
    this.save();
  }
}

function createStore() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && key) return new SupabaseStore(url, key);
  return new LocalStore();
}

module.exports = { createStore, newId, SEED_MODULES, BUCKET };
