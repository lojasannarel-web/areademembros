// Área de Membros Desafio Pilates Cristão
// Handler único: roda local via server.js e na Vercel via api/[...path].js.
// Banco e arquivos no Supabase quando as variáveis estão definidas,
// fallback local em JSON para teste sem Supabase.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createStore, newId, SEED_MODULES } = require('./store');

const ROOT = path.join(__dirname, '..');
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'admin@pilatescristao.local').toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const PROVISION_SECRET = process.env.PROVISION_SECRET || '';
const SESSION_DAYS = 30;

const store = createStore();
const cakto = require('./cakto');
const community = require('./community');

function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pw, salt, 64).toString('hex');
  return salt + ':' + hash;
}
function checkPassword(pw, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hash] = stored.split(':');
  const test = crypto.scryptSync(pw, salt, 64).toString('hex');
  const a = Buffer.from(hash), b = Buffer.from(test);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function tokenHash(token) { return crypto.createHash('sha256').update(token).digest('hex'); }
function publicUser(u) { return { id: u.id, name: u.name, email: u.email, role: u.role, level: u.level, blocked: u.blocked }; }

// Admin inicial e módulos iniciais, uma vez por processo.
let initPromise = null;
function ensureInit() {
  if (!initPromise) {
    initPromise = (async () => {
      const modules = await store.listModules();
      if (!modules.length) {
        for (const m of SEED_MODULES) await store.createModule({ id: newId(), ...m });
      }
      if (!ADMIN_PASSWORD) {
        console.warn('AVISO: defina ADMIN_PASSWORD para criar o admin inicial.');
        return;
      }
      const admin = await store.getUserByEmail(ADMIN_EMAIL);
      if (!admin) {
        await store.createUser({
          id: newId(), name: 'Administradora', email: ADMIN_EMAIL,
          password: hashPassword(ADMIN_PASSWORD), role: 'admin', level: 3,
          blocked: false, phone: '', createdAt: new Date().toISOString()
        });
        console.log('Admin criado:', ADMIN_EMAIL);
      }
    })().catch(err => { initPromise = null; throw err; });
  }
  return initPromise;
}

async function currentUser(req) {
  const m = (req.headers.cookie || '').match(/session=([a-f0-9]+)/);
  if (!m) return null;
  const userId = await store.getSessionUserId(tokenHash(m[1]));
  if (!userId) return null;
  const user = await store.getUserById(userId);
  return user && !user.blocked ? user : null;
}

function send(res, code, body, type) {
  const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(code, { 'Content-Type': type || 'application/json; charset=utf-8' });
  res.end(data);
}
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    const max = limit || 2 * 1024 * 1024;
    req.on('data', c => { size += c.length; if (size > max) { reject(new Error('arquivo grande demais')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function jsonBody(req) { const b = await readBody(req); return b.length ? JSON.parse(b.toString()) : {}; }

function signR2Download(key, method = 'GET') {
  const { R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = process.env;
  if (!R2_ACCOUNT_ID || !R2_BUCKET || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) return '';
  const encode = value => encodeURIComponent(value).replace(/[!'()*]/g, ch => '%' + ch.charCodeAt(0).toString(16).toUpperCase());
  const host = R2_ACCOUNT_ID + '.r2.cloudflarestorage.com';
  const objectPath = '/' + encode(R2_BUCKET) + '/' + key.split('/').map(encode).join('/');
  const date = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const day = date.slice(0, 8);
  const scope = day + '/auto/s3/aws4_request';
  const query = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', R2_ACCESS_KEY_ID + '/' + scope],
    ['X-Amz-Date', date],
    ['X-Amz-Expires', '3600'],
    ['X-Amz-SignedHeaders', 'host']
  ].map(([name, value]) => encode(name) + '=' + encode(value)).join('&');
  const canonical = [method, objectPath, query, 'host:' + host + '\n', 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const hash = crypto.createHash('sha256').update(canonical).digest('hex');
  const hmac = (secret, value) => crypto.createHmac('sha256', secret).update(value).digest();
  const signingKey = hmac(hmac(hmac(hmac('AWS4' + R2_SECRET_ACCESS_KEY, day), 'auto'), 's3'), 'aws4_request');
  const signature = hmac(signingKey, ['AWS4-HMAC-SHA256', date, scope, hash].join('\n')).toString('hex');
  return 'https://' + host + objectPath + '?' + query + '&X-Amz-Signature=' + signature;
}
const UPGRADE_CHECKOUT = 'https://pay.cakto.com.br/9n6e7ea';
// Upgrade da Básica escrita (R$14,90, sem vídeos) para a Completa: total R$10,00, sem bump.
const UPGRADE_WRITTEN_CHECKOUT = 'https://pay.cakto.com.br/h4wp733';
const ORDER_NAMES = {
  1: 'Desafio Pilates Cristão / Básica',
  2: 'Aperta o Play + SOS Joelho e Coluna',
  3: 'Destrava Coluna + Pernas Firmes + Barriga Leve',
  4: 'Desafio Pilates Cristão / Completa',
  5: 'Upgrade para Completa',
  6: 'Desafio Pilates Cristão / Básica escrita + comunidade',
  7: 'Upgrade R$10 para Completa'
};
// PDFs dos produtos no R2 privado, chave pdfs/<arquivo>. Download só pela rota autenticada.
const MATERIALS = [
  { level: 1, title: 'Destrava 21, Desafio Completo', key: 'pdfs/01-Destrava-21-Desafio-Completo.pdf' },
  { level: 1, title: 'Biblioteca de Movimentos na Parede', key: 'pdfs/02-Biblioteca-de-Movimentos-na-Parede.pdf' },
  { level: 1, title: 'Mapa das 21 Manhãs', key: 'pdfs/03-Mapa-das-21-Manhãs.pdf' },
  { level: 1, title: 'Manhãs com Deus', key: 'pdfs/04-Manhãs-com-Deus.pdf' },
  { level: 2, title: 'Aperta o Play', key: 'pdfs/05-Aperta-o-Play.pdf' },
  { level: 2, title: 'SOS Joelho e Coluna', key: 'pdfs/06-SOS-Joelho-e-Coluna.pdf' },
  { level: 3, title: 'Destrava Coluna em 30 Dias', key: 'pdfs/07-Destrava-Coluna-em-30-Dias.pdf' },
  { level: 3, title: 'Pernas Firmes', key: 'pdfs/08-Pernas-Firmes.pdf' },
  { level: 3, title: 'Barriga Leve', key: 'pdfs/09-Barriga-Leve.pdf' },
  { level: 3, title: '365 Manhãs com as Mulheres da Bíblia', key: 'pdfs/10-365-Manhas-com-as-Mulheres-da-Biblia.pdf' },
  { level: 3, title: '30 Dias de Oração pela Família', key: 'pdfs/11-30-Dias-de-Oracao-pela-Familia.pdf' }
];
// Máscara de acesso: bit0=nível1 antigo (materiais + aulas em vídeo),
// bit1=nível2, bit2=nível3, bit3=Básica escrita (comunidade + materiais
// escritos do nível 1, SEM aulas em vídeo).
const WRITTEN_MASK = 8;
function hasWritten(user) {
  return user.role === 'admin' || (user.caktoAccessMask == null
    ? user.level >= 1
    : (user.legacyLevel || 0) >= 1 || !!(user.caktoAccessMask & 1) || !!(user.caktoAccessMask & WRITTEN_MASK));
}
function hasVideos(user) {
  return user.role === 'admin' || (user.caktoAccessMask == null
    ? user.level >= 1
    : (user.legacyLevel || 0) >= 1 || !!(user.caktoAccessMask & 1));
}
function canAccessLevel(user, level) {
  if (level === 1) return hasWritten(user);
  return user.role === 'admin' || (user.caktoAccessMask == null
    ? level <= user.level
    : level <= (user.legacyLevel || 0) || !!(user.caktoAccessMask & (1 << (level - 1))));
}
// Módulos de curso (vídeo) nível 1 exigem aulas liberadas; módulos só de
// material são julgados por canAccessLevel no chamador.
function canAccessModule(user, module) {
  if (module.level === 1) return hasVideos(user);
  return canAccessLevel(user, module.level);
}

// Arquivo no Supabase Storage fica guardado como storage:caminho e vira link assinado na leitura.
async function resolveUrl(value) {
  if (!value || !value.startsWith('storage:')) return value || '';
  if (store.mode !== 'supabase') return '';
  try { return await store.signDownloadUrl(value.slice('storage:'.length), 3600); }
  catch { return ''; }
}

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.pdf': 'application/pdf' };

async function handler(req, res) {
  const url = new URL(req.url, 'http://localhost');
  // Na Vercel, api/[...path].js só casa um segmento (/api/me). Rotas com dois
  // ou mais segmentos (/api/community/state, /api/admin/students/<id>) caíam
  // no 404 texto puro da Vercel, fora do handler. O rewrite do vercel.json
  // manda essas rotas para /api/__handler?__path=community/state e aqui o
  // caminho original é reconstruído. A autenticação abaixo vale igual.
  let p = url.pathname;
  if (p === '/api/__handler') {
    const routed = (url.searchParams.get('__path') || '').replace(/\/+$/, '');
    url.searchParams.delete('__path');
    if (/^[a-z0-9-]+(\/[a-zA-Z0-9-]+)+$/.test(routed)) p = '/api/' + routed;
  }
  try {
    if (p === '/api/oferta-events' && req.method === 'POST') {
      const origin = req.headers.origin;
      if (origin !== 'https://' + req.headers.host && origin !== 'http://' + req.headers.host) {
        return send(res, 403, { error: 'Origem inválida.' });
      }
      let event;
      try { event = JSON.parse((await readBody(req, 1024)).toString()); }
      catch { return send(res, 400, { error: 'Evento inválido.' }); }
      const { name, eventID, plan } = event || {};
      const isCheckout = name === 'DirectCheckoutClick' || name === 'InitiateCheckout';
      const allowed = ['VSLPlay', 'VSLProgress25', 'VSLProgress50', 'VSLProgress75', 'OfferView', 'DirectCheckoutClick', 'InitiateCheckout'];
      const suffix = typeof eventID === 'string' && eventID.match(/^[a-f0-9-]{36}\.([A-Za-z0-9.]+)$/)?.[1];
      const expected = name === 'DirectCheckoutClick' ? `${name}.${plan}` : name;
      if (!allowed.includes(name) || suffix !== expected || (isCheckout ? !['basic', 'complete'].includes(plan) : plan !== undefined)) {
        return send(res, 400, { error: 'Evento inválido.' });
      }
      console.info(JSON.stringify({ topic: 'oferta-event', name, eventID, plan }));
      res.writeHead(204, { 'Cache-Control': 'no-store' });
      return res.end();
    }
    if (p.startsWith('/api/')) await ensureInit();

    // ---------- Quiz e integração Cakto ----------
    if (p === '/api/quiz-events' && req.method === 'POST') {
      const body = await readBody(req, 4096);
      const valid = await cakto.recordQuiz(store, JSON.parse(body.toString()));
      return send(res, valid ? 200 : 400, { ok: valid });
    }
    if (p === '/api/cakto-webhook' && req.method === 'POST') {
      const result = await cakto.handleEvent(store, req, await readBody(req, 1024 * 1024), hashPassword);
      return send(res, result.status, result.body);
    }
    if (p === '/api/cakto-login' && req.method === 'GET') {
      const token = url.searchParams.get('token') || '';
      if (!/^[a-f0-9]{64}$/.test(token)) return send(res, 400, 'Link inválido.');
      return send(res, 200, '<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Desafio Pilates Cristão</title><body style="font:20px system-ui;padding:32px;background:#fdf6ec"><form method="post"><input type="hidden" name="token" value="'+token+'"><label>Crie uma senha para entrar novamente<input name="password" type="password" autocomplete="new-password" minlength="6" required style="display:block;font:inherit;width:100%;padding:12px;margin:12px 0"></label><button style="font:inherit;padding:16px;width:100%;background:#294d40;color:white;border:0;border-radius:10px">Entrar nas minhas aulas</button></form></body></html>', 'text/html; charset=utf-8');
    }
    if (p === '/api/cakto-login' && req.method === 'POST') {
      const form = new URLSearchParams((await readBody(req,4096)).toString());
      const password = form.get('password') || '';
      if(password.length < 6 || password.length > 128) return send(res,400,'Escolha uma senha de 6 a 128 caracteres.');
      const user = await cakto.redeemLogin(store, form.get('token'));
      if(user) await store.updateUser(user.id,{password:hashPassword(password)});
      if (!user) return send(res, 401, 'Link inválido, usado ou expirado.');
      const session = crypto.randomBytes(32).toString('hex');
      await store.createSession(tokenHash(session),user.id,new Date(Date.now()+SESSION_DAYS*86400000).toISOString());
      res.writeHead(303,{'Location':'/','Set-Cookie':`session=${session}; HttpOnly; Path=/; Max-Age=${SESSION_DAYS*86400}; SameSite=Lax; Secure`});
      return res.end();
    }

    // ---------- API pública ----------
    if (p === '/api/login' && req.method === 'POST') {
      const { email, password } = await jsonBody(req);
      const user = await store.getUserByEmail(String(email || '').trim().toLowerCase());
      if (!user || !checkPassword(String(password || ''), user.password)) return send(res, 401, { error: 'E-mail ou senha incorretos.' });
      if (user.blocked) return send(res, 403, { error: 'Seu acesso está pausado. Chama a gente no WhatsApp que resolvemos juntas.' });
      const token = crypto.randomBytes(32).toString('hex');
      const expires = new Date(Date.now() + SESSION_DAYS * 24 * 3600 * 1000).toISOString();
      await store.createSession(tokenHash(token), user.id, expires);
      const secure = (req.headers['x-forwarded-proto'] === 'https' || process.env.NODE_ENV === 'production') ? '; Secure' : '';
      res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': `session=${token}; HttpOnly; Path=/; Max-Age=${SESSION_DAYS * 24 * 3600}; SameSite=Lax${secure}` });
      return res.end(JSON.stringify({ user: publicUser(user) }));
    }
    if (p === '/api/logout' && req.method === 'POST') {
      const m = (req.headers.cookie || '').match(/session=([a-f0-9]+)/);
      if (m) await store.deleteSession(tokenHash(m[1]));
      res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': 'session=; HttpOnly; Path=/; Max-Age=0' });
      return res.end('{"ok":true}');
    }
    if (p === '/api/me') {
      const user = await currentUser(req);
      return send(res, user ? 200 : 401, user ? { user: publicUser(user) } : { error: 'sem sessão' });
    }

    // ---------- Liberação automática (Leona) ----------
    if (p === '/api/provision' && req.method === 'POST') {
      if (!PROVISION_SECRET) return send(res, 503, { error: 'PROVISION_SECRET não configurada no servidor.' });
      if (req.headers['x-provision-secret'] !== PROVISION_SECRET) return send(res, 401, { error: 'chave inválida' });
      const { name, email, level, phone } = await jsonBody(req);
      const emailText = String(email || '').trim().toLowerCase();
      const matches = emailText.match(/[a-z0-9.!#$%&'*+/=?^_\x60{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+/g) || [];
      const cleanEmail = matches.length === 1 ? matches[0] : '';
      // Reject a partial domain match rather than silently provisioning a different address.
      const matchEnd = cleanEmail ? emailText.indexOf(cleanEmail) + cleanEmail.length : 0;
      const suffix = emailText.slice(matchEnd);
      const invalidDomainSuffix = /^\s*\.\s*[a-z0-9]/i.test(suffix) || /^[a-z0-9_-]/i.test(suffix);
      if (emailText.split('@').length !== 2 || !cleanEmail || invalidDomainSuffix || cleanEmail.length > 254 || cleanEmail.startsWith('.') || cleanEmail.includes('..') || cleanEmail.split('@')[0].endsWith('.')) {
        return send(res, 400, { error: 'e-mail inválido' });
      }
      const lvl = Number(level);
      if (![1, 2, 3].includes(lvl)) return send(res, 400, { error: 'nível inválido' });
      let user = await store.getUserByEmail(cleanEmail);
      if (user && user.role !== 'aluna') return send(res, 409, { error: 'e-mail indisponível' });
      let password = null;
      if (!user) {
        password = 'luz' + crypto.randomInt(100, 1000);
        user = await store.createUser({
          id: newId(), name: name || 'Aluna', email: cleanEmail, password: hashPassword(password),
          role: 'aluna', level: lvl, blocked: false, phone: phone || '', createdAt: new Date().toISOString()
        });
      } else {
        user = await store.updateUser(user.id, {
          level: Math.max(user.level, lvl), blocked: false,
          ...(user.caktoAccessMask != null ? {legacyLevel: Math.max(user.legacyLevel || 0,lvl)} : {}),
          ...(name ? { name } : {}), ...(phone ? { phone } : {})
        });
      }
      const accessUrl = process.env.PUBLIC_URL || 'https://area-de-membros-pilates-cristao.vercel.app';
      return send(res, 200, {
        ok: true, email: user.email, password, level: user.level, created: !!password,
        message: password
          ? `Seu acesso às aulas está liberado. Entra aqui: ${accessUrl} com o e-mail ${user.email} e a senha ${password}. Guarda essa senha com carinho.`
          : `Seu acesso está liberado no nível ${user.level}. Entra aqui: ${accessUrl} com o e-mail ${user.email} e a mesma senha de antes.`
      });
    }

    // VSL pública servida do R2 privado por URL assinada (range/seek pelo R2).
    if (p === '/api/vsl-video' && (req.method === 'GET' || req.method === 'HEAD')) {
      const signed = signR2Download('vsl/vsl-pilates-cristao-20261231.mp4', req.method);
      if (!signed) return send(res, 503, { error: 'vídeo indisponível' });
      res.writeHead(307, { Location: signed, 'Cache-Control': 'public, max-age=300', 'Referrer-Policy': 'no-referrer' });
      return res.end();
    }

    // ---------- API autenticada ----------
    if (p.startsWith('/api/')) {
      const user = await currentUser(req);
      if (!user) return send(res, 401, { error: 'faça login' });
      const admin = user.role === 'admin';

      if (p.startsWith('/api/community/')) {
        const origin = req.headers.origin;
        const sameOrigin = origin === 'https://' + req.headers.host
          || (process.env.NODE_ENV !== 'production' && origin === 'http://' + req.headers.host);
        return await community.handle({store, user, path:p, req, url, send, res, signR2Download, sameOrigin});
      }

      if (p === '/api/video' && (req.method === 'GET' || req.method === 'HEAD')) {
        const lessonId = url.searchParams.get('lesson') || '';
        if (!/^[a-f0-9-]{36}$/i.test(lessonId)) return send(res, 404, { error: 'aula não encontrada' });
        const [modules, lessons] = await Promise.all([store.listModules(), store.listLessons()]);
        const lesson = lessons.find(l => l.id === lessonId);
        const module = lesson && modules.find(m => m.id === lesson.moduleId);
        if (!lesson || !module || !canAccessModule(user, module) || !lesson.videoUrl || !lesson.videoUrl.startsWith('r2:')) {
          return send(res, 404, { error: 'aula não encontrada' });
        }
        const signed = signR2Download(lesson.videoUrl.slice(3), req.method);
        if (!signed) return send(res, 503, { error: 'vídeo indisponível' });
        res.writeHead(307, { Location: signed, 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' });
        return res.end();
      }

      if ((p === '/api/file' || p === '/api/material') && (req.method === 'GET' || req.method === 'HEAD')) {
        let key = '';
        if (p === '/api/material') {
          const mat = MATERIALS.find(x => x.key === (url.searchParams.get('key') || ''));
          if (!mat || !canAccessLevel(user, mat.level)) return send(res, 404, { error: 'material não encontrado' });
          key = mat.key;
        } else {
          const lessonId = url.searchParams.get('lesson') || '';
          if (!/^[a-f0-9-]{36}$/i.test(lessonId)) return send(res, 404, { error: 'material não encontrado' });
          const [modules, lessons] = await Promise.all([store.listModules(), store.listLessons()]);
          const lesson = lessons.find(l => l.id === lessonId);
          const module = lesson && modules.find(m => m.id === lesson.moduleId);
          const fileAllowed = lesson && module && (canAccessModule(user, module) ||
            (module.level === 1 && !lesson.videoUrl && hasWritten(user)));
          if (!lesson || !module || !fileAllowed || !lesson.fileUrl || !lesson.fileUrl.startsWith('r2:')) {
            return send(res, 404, { error: 'material não encontrado' });
          }
          key = lesson.fileUrl.slice(3);
        }
        const signed = signR2Download(key, req.method);
        if (!signed) return send(res, 503, { error: 'material indisponível' });
        res.writeHead(307, { Location: signed, 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' });
        return res.end();
      }

      if (p === '/api/content' && req.method === 'GET') {
        const [allModules, allLessons, progress] = await Promise.all([
          store.listModules(), store.listLessons(), store.listProgress(user.id)
        ]);
        const done = new Set(progress.map(x => x.lessonId));
        const modules = await Promise.all(allModules.map(async m => {
          const rawLessons = allLessons.filter(l => l.moduleId === m.id);
          const kind = (rawLessons.length && rawLessons.every(l => !l.videoUrl && l.fileUrl)) || /pdf|materiais/i.test(m.title || '') ? 'material' : 'curso';
          const locked = kind === 'material' ? !canAccessLevel(user, m.level) : !canAccessModule(user, m);
          return {
            ...m, locked, kind,
            coverRaw: admin ? m.cover : '',
            cover: await resolveUrl(m.cover),
            lessons: await Promise.all(allLessons.filter(l => l.moduleId === m.id).map(async l => locked ? {
              id: l.id, moduleId: l.moduleId, title: l.title, description: '', order: l.order,
              videoUrl: '', fileUrl: '', fileName: '', videoRaw: '', fileRaw: '', done: false, locked: true
            } : {
              ...l,
              videoRaw: admin ? l.videoUrl : '', fileRaw: admin ? l.fileUrl : '',
              videoUrl: l.videoUrl && l.videoUrl.startsWith('r2:') ? '/api/video?lesson=' + l.id : await resolveUrl(l.videoUrl),
              fileUrl: l.fileUrl && l.fileUrl.startsWith('r2:') ? '/api/file?lesson=' + l.id : await resolveUrl(l.fileUrl),
              done: done.has(l.id)
            }))
          };
        }));
        const all = modules.filter(m => !m.locked && m.kind !== 'material').flatMap(m => m.lessons);
        const materials = MATERIALS.map((mat,index) => ({
          level: mat.level, title: mat.title, locked: !canAccessLevel(user, mat.level),
          cover: '/pc-material-' + String(index+1).padStart(2,'0') + '.jpg',
          url: canAccessLevel(user, mat.level) ? '/api/material?key=' + encodeURIComponent(mat.key) : ''
        }));
        const writtenOnly = hasWritten(user) && !hasVideos(user);
        const upgrade = writtenOnly
          ? { price: 'R$10,00', checkout: UPGRADE_WRITTEN_CHECKOUT }
          : { price: 'R$5,00', checkout: UPGRADE_CHECKOUT };
        const bumps = hasWritten(user) ? [...(writtenOnly ? [1] : []), 2, 3].map(level => ({
          level, name: 'Oferta Completa', price: upgrade.price,
          owned: level === 1 ? hasVideos(user) : canAccessLevel(user, level),
          checkoutUrl: upgrade.checkout + '?email=' + encodeURIComponent(user.email)
        })) : [];
        return send(res, 200, { user: publicUser(user), modules, materials, bumps, totalLessons: all.length, doneLessons: all.filter(l => l.done).length });
      }
      if (p === '/api/progress' && req.method === 'POST') {
        const { lessonId, done } = await jsonBody(req);
        await store.setProgress(user.id, lessonId, !!done);
        return send(res, 200, { ok: true });
      }
      if (p === '/api/change-password' && req.method === 'POST') {
        const { current, next } = await jsonBody(req);
        if (!checkPassword(String(current || ''), user.password)) return send(res, 400, { error: 'senha atual incorreta' });
        if (!next || String(next).length < 6) return send(res, 400, { error: 'a nova senha precisa de pelo menos 6 caracteres' });
        await store.updateUser(user.id, { password: hashPassword(String(next)) });
        return send(res, 200, { ok: true });
      }

      if (!admin) return send(res, 403, { error: 'só admin' });

      // Admin: módulos
      if (p === '/api/admin/modules' && req.method === 'POST') {
        const b = await jsonBody(req);
        const existing = await store.listModules();
        const mod = await store.createModule({
          id: newId(), title: b.title || 'Novo módulo', description: b.description || '',
          cover: b.cover || '', level: Number(b.level) || 1, order: existing.length + 1
        });
        return send(res, 200, mod);
      }
      const modMatch = p.match(/^\/api\/admin\/modules\/([a-zA-Z0-9-]+)$/);
      if (modMatch && req.method === 'PUT') {
        const b = await jsonBody(req);
        const fields = {};
        if (b.title !== undefined) fields.title = b.title;
        if (b.description !== undefined) fields.description = b.description;
        if (b.cover !== undefined) fields.cover = b.cover;
        if (b.level !== undefined) fields.level = Number(b.level) || 1;
        if (b.order !== undefined) fields.order = Number(b.order) || 1;
        const mod = await store.updateModule(modMatch[1], fields);
        if (!mod) return send(res, 404, { error: 'módulo não encontrado' });
        return send(res, 200, mod);
      }
      if (modMatch && req.method === 'DELETE') {
        await store.deleteModule(modMatch[1]);
        return send(res, 200, { ok: true });
      }
      // Admin: aulas
      if (p === '/api/admin/lessons' && req.method === 'POST') {
        const b = await jsonBody(req);
        const siblings = (await store.listLessons()).filter(l => l.moduleId === b.moduleId);
        const lesson = await store.createLesson({
          id: newId(), moduleId: b.moduleId, title: b.title || 'Nova aula', description: b.description || '',
          videoUrl: b.videoUrl || '', fileUrl: b.fileUrl || '', fileName: b.fileName || '', order: siblings.length + 1
        });
        return send(res, 200, lesson);
      }
      const lessonMatch = p.match(/^\/api\/admin\/lessons\/([a-zA-Z0-9-]+)$/);
      if (lessonMatch && req.method === 'PUT') {
        const b = await jsonBody(req);
        const fields = {};
        if (b.title !== undefined) fields.title = b.title;
        if (b.description !== undefined) fields.description = b.description;
        if (b.videoUrl !== undefined) fields.videoUrl = b.videoUrl;
        if (b.fileUrl !== undefined) fields.fileUrl = b.fileUrl;
        if (b.fileName !== undefined) fields.fileName = b.fileName;
        if (b.order !== undefined) fields.order = Number(b.order) || 1;
        if (b.moduleId !== undefined) fields.moduleId = b.moduleId;
        const lesson = await store.updateLesson(lessonMatch[1], fields);
        if (!lesson) return send(res, 404, { error: 'aula não encontrada' });
        return send(res, 200, lesson);
      }
      if (lessonMatch && req.method === 'DELETE') {
        await store.deleteLesson(lessonMatch[1]);
        return send(res, 200, { ok: true });
      }
      // Admin: upload. No Supabase, o navegador manda o arquivo direto ao Storage
      // com URL assinada, sem passar pela Vercel. No modo local, sobe para uploads/.
      if (p === '/api/admin/upload-url' && req.method === 'POST') {
        const { name } = await jsonBody(req);
        const safe = String(name || 'arquivo').replace(/[^a-zA-Z0-9._-]/g, '_');
        const objectPath = Date.now() + '-' + safe;
        if (store.mode === 'supabase') {
          const uploadUrl = await store.createUploadUrl(objectPath);
          return send(res, 200, { mode: 'supabase', uploadUrl, url: 'storage:' + objectPath, name: safe });
        }
        return send(res, 200, { mode: 'local', uploadUrl: '/api/admin/upload-raw?name=' + encodeURIComponent(objectPath), url: '/uploads/' + objectPath, name: safe });
      }
      if (p === '/api/admin/upload-raw' && req.method === 'PUT') {
        if (store.mode !== 'local') return send(res, 400, { error: 'upload direto só no modo local' });
        const objectPath = path.basename(url.searchParams.get('name') || 'arquivo');
        const body = await readBody(req, 300 * 1024 * 1024);
        fs.writeFileSync(path.join(store.uploadsDir, objectPath), body);
        return send(res, 200, { ok: true, url: '/uploads/' + objectPath });
      }
      // Admin: quem comprou cada bump
      if (p === '/api/admin/bumps' && req.method === 'GET') {
        const [orders, students] = await Promise.all([store.listOrders(), store.listStudents()]);
        const byEmail = new Map(students.map(u => [u.email, u]));
        const rows = orders.map(o => ({
          email: o.email, name: byEmail.get(o.email)?.name || '', level: o.level,
          product: ORDER_NAMES[o.level] || 'Produto desconhecido',
          status: o.status, amount: o.amount, occurredAt: o.occurredAt,
          accessLevel: byEmail.get(o.email)?.level ?? null
        }));
        const summary = [1, 2, 3, 4, 5, 6, 7].map(level => ({
          level, product: ORDER_NAMES[level],
          paid: rows.filter(r => r.level === level && r.status === 'paid').length
        }));
        return send(res, 200, { orders: rows, summary });
      }
      // Admin: alunas
      if (p === '/api/admin/students' && req.method === 'GET') {
        const [students, lessons, progress] = await Promise.all([
          store.listStudents(), store.listLessons(), store.listProgress(null)
        ]);
        return send(res, 200, {
          students: students.map(u => ({
            ...publicUser(u), phone: u.phone || '', createdAt: u.createdAt,
            doneLessons: progress.filter(x => x.userId === u.id).length
          })),
          totalLessons: lessons.length
        });
      }
      if (p === '/api/admin/students' && req.method === 'POST') {
        const b = await jsonBody(req);
        const email = String(b.email || '').trim().toLowerCase();
        if (!email.includes('@')) return send(res, 400, { error: 'e-mail inválido' });
        if (await store.getUserByEmail(email)) return send(res, 400, { error: 'já existe conta com esse e-mail' });
        const password = b.password || ('luz' + crypto.randomInt(100, 1000));
        const student = await store.createUser({
          id: newId(), name: b.name || 'Aluna', email, password: hashPassword(password),
          role: 'aluna', level: Number(b.level) || 1, blocked: false, phone: b.phone || '',
          createdAt: new Date().toISOString()
        });
        return send(res, 200, { student: publicUser(student), password });
      }
      const studentMatch = p.match(/^\/api\/admin\/students\/([a-zA-Z0-9-]+)$/);
      if (studentMatch && req.method === 'PUT') {
        const b = await jsonBody(req);
        const fields = {};
        if (b.level) { fields.level = Number(b.level); const target = await store.getUserById(studentMatch[1]); if(target?.caktoAccessMask != null) fields.legacyLevel = Number(b.level); }
        if (typeof b.blocked === 'boolean') fields.blocked = b.blocked;
        if (b.name) fields.name = b.name;
        let password = null;
        if (b.resetPassword) { password = 'luz' + crypto.randomInt(100, 1000); fields.password = hashPassword(password); }
        const student = await store.updateUser(studentMatch[1], fields);
        if (!student) return send(res, 404, { error: 'aluna não encontrada' });
        return send(res, 200, { student: publicUser(student), password });
      }
      return send(res, 404, { error: 'rota não encontrada' });
    }

    // ---------- Arquivos locais (só no modo local; na Vercel o public é estático) ----------
    let filePath;
    if (p.startsWith('/uploads/') && store.mode === 'local') filePath = path.join(store.uploadsDir, path.basename(p));
    else if (p === '/') filePath = path.join(ROOT, 'public', 'index.html');
    else filePath = path.join(ROOT, 'public', path.basename(p));
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return send(res, 404, 'não encontrado', 'text/plain');
    const ext = path.extname(filePath).toLowerCase();
    const stat = fs.statSync(filePath);
    const range = req.headers.range;
    if (range && (ext === '.mp4' || ext === '.webm' || ext === '.mp3')) {
      const [start, end] = range.replace('bytes=', '').split('-').map(x => x ? parseInt(x) : null);
      const s = start || 0, e = end || stat.size - 1;
      res.writeHead(206, { 'Content-Type': MIME[ext], 'Content-Range': `bytes ${s}-${e}/${stat.size}`, 'Accept-Ranges': 'bytes', 'Content-Length': e - s + 1 });
      return fs.createReadStream(filePath, { start: s, end: e }).pipe(res);
    }
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Length': stat.size });
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    console.error(err);
    send(res, 500, { error: 'erro interno' });
  }
}

module.exports = { handler, store };
