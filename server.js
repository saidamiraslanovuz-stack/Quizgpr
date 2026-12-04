'use strict';
/**
 * QuizGPT server — zero external dependencies (Node 18.17+).
 *  - Serves the web app from /public (gzip + ETag).
 *  - Exposes a small JSON API that talks to OpenAI-compatible AI providers.
 *  - Keeps API keys on the server: from environment variables, or per-session in memory.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const config = require('./src/config');
const { PRESETS, ProviderError, chat, listModels, publicPresets } = require('./src/providers');
const V = require('./src/validate');
const { SessionStore, parseCookies, sessionCookie, COOKIE } = require('./src/sessions');
const P = require('./src/prompts');

const sessions = new SessionStore(config.sessionTtlMs);
const PUBLIC_DIR = path.join(__dirname, 'public');

/* ----------------------------- Static files ----------------------------- */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};
const COMPRESSIBLE = new Set(['.html', '.css', '.js', '.json', '.svg', '.webmanifest', '.txt']);
const staticCache = new Map();

function loadStatic(rel) {
  if (!config.isProduction) staticCache.delete(rel);
  if (staticCache.has(rel)) return staticCache.get(rel);
  const abs = path.join(PUBLIC_DIR, rel);
  if (!abs.startsWith(PUBLIC_DIR + path.sep)) return null;
  let body;
  try {
    const st = fs.statSync(abs);
    if (!st.isFile()) return null;
    body = fs.readFileSync(abs);
  } catch {
    return null;
  }
  const ext = path.extname(abs).toLowerCase();
  const entry = {
    body,
    gzip: COMPRESSIBLE.has(ext) ? zlib.gzipSync(body, { level: 9 }) : null,
    type: MIME[ext] || 'application/octet-stream',
    etag: '"' + crypto.createHash('sha1').update(body).digest('base64url').slice(0, 20) + '"',
  };
  staticCache.set(rel, entry);
  return entry;
}

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname).replace(/^\/+/, '');
  if (!rel || rel.endsWith('/')) rel += 'index.html';
  if (rel.includes('\0') || rel.split('/').some((seg) => seg === '..')) return sendJson(res, 400, { error: 'Bad path' });
  let entry = loadStatic(rel);
  if (!entry && !path.extname(rel)) entry = loadStatic('index.html'); // SPA fallback
  if (!entry) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Not found');
  }
  const headers = { 'Content-Type': entry.type, ETag: entry.etag, 'Cache-Control': 'no-cache', Vary: 'Accept-Encoding' };
  if (req.headers['if-none-match'] === entry.etag) {
    res.writeHead(304, headers);
    return res.end();
  }
  const useGzip = entry.gzip && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  if (useGzip) headers['Content-Encoding'] = 'gzip';
  const body = useGzip ? entry.gzip : entry.body;
  headers['Content-Length'] = body.length;
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : body);
}

/* ------------------------------ Utilities ------------------------------- */

function setSecurityHeaders(res) {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  if (config.isProduction) res.setHeader('Strict-Transport-Security', 'max-age=15552000');
}

function sendJson(res, status, obj, extraHeaders = {}) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(body), ...extraHeaders });
  res.end(body);
}

function readJson(req, limit) {
  return new Promise((resolve, reject) => {
    const type = req.headers['content-type'] || '';
    if (!type.startsWith('application/json')) return reject(Object.assign(new Error('Content-Type must be application/json.'), { status: 415 }));
    const declared = parseInt(req.headers['content-length'] || '0', 10);
    if (declared > limit) return reject(Object.assign(new Error('Request is too large. Images must be under ' + Math.round(config.maxImageBytes / 1048576) + ' MB.'), { status: 413 }));
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(Object.assign(new Error('Request is too large.'), { status: 413 }));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      try {
        const data = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
        resolve(data);
      } catch {
        reject(Object.assign(new Error('Invalid JSON body.'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function clientIp(req) {
  if (config.trustProxy) {
    const fwd = (req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (fwd) return fwd;
  }
  return req.socket.remoteAddress || 'unknown';
}

const rateBuckets = new Map();
function rateLimited(req) {
  const ip = clientIp(req);
  const now = Date.now();
  const list = (rateBuckets.get(ip) || []).filter((t) => now - t < 60000);
  if (list.length >= config.rateLimitPerMinute) {
    rateBuckets.set(ip, list);
    return true;
  }
  list.push(now);
  rateBuckets.set(ip, list);
  return false;
}
setInterval(() => {
  const now = Date.now();
  for (const [ip, list] of rateBuckets) if (!list.some((t) => now - t < 60000)) rateBuckets.delete(ip);
}, 60000).unref();

function isSecure(req) {
  return config.isProduction || req.socket.encrypted || (config.trustProxy && req.headers['x-forwarded-proto'] === 'https');
}

/* ---- Access code for the server-configured provider (public deployments) ---- */
const ACCESS_COOKIE = 'qg_access';
const ACCESS_SECRET = config.sessionSecret || crypto.randomBytes(32).toString('hex');
const ACCESS_TOKEN = config.accessCode
  ? crypto.createHmac('sha256', ACCESS_SECRET).update('quizgpt-access:' + crypto.createHash('sha256').update(config.accessCode).digest('hex')).digest('base64url')
  : '';

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function hasAccess(req) {
  if (!config.accessCode) return true;
  return safeEqual(parseCookies(req.headers.cookie)[ACCESS_COOKIE] || '', ACCESS_TOKEN);
}

function accessCookie(value, req, maxAgeSec) {
  return [`${ACCESS_COOKIE}=${value}`, 'Path=/api', 'HttpOnly', 'SameSite=Strict', `Max-Age=${maxAgeSec}`, isSecure(req) ? 'Secure' : ''].filter(Boolean).join('; ');
}

function getSession(req) {
  return sessions.get(parseCookies(req.headers.cookie)[COOKIE]);
}

function serverProvider() {
  const s = config.server;
  const preset = PRESETS[s.provider] || PRESETS.custom;
  const baseUrl = s.baseUrl || preset.baseUrl;
  if (!baseUrl || (preset.needsKey && !s.apiKey)) return null;
  return { provider: PRESETS[s.provider] ? s.provider : 'custom', baseUrl, apiKey: s.apiKey, model: s.model, source: 'server' };
}

function activeProvider(req) {
  const sess = getSession(req);
  if (config.allowUserKeys && sess && sess.provider) return { ...sess.provider, source: 'session' };
  return hasAccess(req) ? serverProvider() : null;
}

function describeProvider(p) {
  if (!p) return { configured: false, source: 'none' };
  return {
    configured: true,
    source: p.source,
    provider: p.provider,
    providerLabel: (PRESETS[p.provider] || PRESETS.custom).label,
    baseUrl: p.source === 'session' ? p.baseUrl : new URL(p.baseUrl).host,
    model: p.model || '',
    hasKey: Boolean(p.apiKey),
    keyHint: p.apiKey ? '••••' + p.apiKey.slice(-4) : '',
  };
}

function requireProvider(req) {
  const p = activeProvider(req);
  if (!p) {
    const hint = serverProvider() && !hasAccess(req)
      ? ' Enter the access code in Settings → API configuration, or add your own key there.'
      : config.allowLocalProviders
        ? ' Open Settings → API configuration to add one (Ollama is free and runs locally).'
        : ' Open Settings → API configuration to add one (Google Gemini and Groq have free tiers).';
    throw Object.assign(new Error('No AI provider is connected.' + hint), { status: 503, code: 'no_provider' });
  }
  return p;
}

function pickModel(p, requested) {
  const model = V.cleanModel(requested) || p.model;
  if (!model) throw Object.assign(new Error('Choose an AI model in Settings → API configuration.'), { status: 400, code: 'no_model' });
  return model;
}

/* -------------------------------- API ----------------------------------- */

const api = {
  'GET /api/health': async () => ({ ok: true, name: 'QuizGPT', time: new Date().toISOString() }),

  'GET /api/config': async (req) => ({
    allowUserKeys: config.allowUserKeys,
    allowLocalProviders: config.allowLocalProviders,
    maxImageMB: Math.round(config.maxImageBytes / 1048576),
    hosted: config.isProduction,
    presets: publicPresets(config.allowLocalProviders),
    active: describeProvider(activeProvider(req)),
    serverConfigured: Boolean(serverProvider()),
    accessRequired: Boolean(config.accessCode && serverProvider()),
    serverLocked: Boolean(serverProvider()) && !hasAccess(req),
  }),

  'POST /api/unlock': async (req, res, body) => {
    if (!config.accessCode || !serverProvider()) throw Object.assign(new Error('This site has no shared AI provider to unlock.'), { status: 400 });
    const code = V.cleanText(body.code, 200, 'Access code');
    if (!code || !safeEqual(crypto.createHash('sha256').update(code).digest('hex'), crypto.createHash('sha256').update(config.accessCode).digest('hex'))) {
      throw Object.assign(new Error('That access code is not correct.'), { status: 401, code: 'bad_code' });
    }
    res.setHeader('Set-Cookie', accessCookie(ACCESS_TOKEN, req, 60 * 60 * 24 * 30));
    return { ok: true, active: describeProvider(serverProvider()) };
  },

  'POST /api/lock': async (req, res) => {
    res.setHeader('Set-Cookie', accessCookie('', req, 0));
    const sess = getSession(req);
    return { ok: true, active: describeProvider(sess?.provider ? { ...sess.provider, source: 'session' } : null) };
  },

  'POST /api/config': async (req, res, body) => {
    if (!config.allowUserKeys) throw Object.assign(new Error('This server does not accept user-provided API keys.'), { status: 403 });
    const providerId = PRESETS[body.provider] ? body.provider : 'custom';
    const preset = PRESETS[providerId];
    const baseUrl = V.cleanBaseUrl(body.baseUrl || preset.baseUrl, config.allowLocalProviders);
    let apiKey = V.cleanText(body.apiKey, V.LIMITS.apiKey, 'API key');
    if (/\s/.test(apiKey)) throw new V.ValidationError('API key must not contain spaces.');
    const model = V.cleanModel(body.model);

    let sess = getSession(req);
    if (!apiKey && body.keepKey && sess?.provider?.apiKey && sess.provider.provider === providerId) apiKey = sess.provider.apiKey;
    if (preset.needsKey && !apiKey) throw new V.ValidationError(`${preset.label} requires an API key.`);

    if (!sess) sess = sessions.create();
    sess.provider = { provider: providerId, baseUrl, apiKey, model };
    sess.expires = Date.now() + config.sessionTtlMs;
    res.setHeader('Set-Cookie', sessionCookie(sess.id, { secure: isSecure(req), maxAgeSec: Math.floor(config.sessionTtlMs / 1000) }));
    return { ok: true, active: describeProvider({ ...sess.provider, source: 'session' }) };
  },

  'DELETE /api/config': async (req, res) => {
    const sess = getSession(req);
    if (sess) sessions.destroy(sess.id);
    res.setHeader('Set-Cookie', sessionCookie('', { secure: isSecure(req), maxAgeSec: 0 }));
    return { ok: true, active: describeProvider(hasAccess(req) ? serverProvider() : null) };
  },

  'GET /api/models': async (req) => {
    const p = requireProvider(req);
    const models = await listModels(p, 15000);
    return { models, current: p.model || '' };
  },

  'POST /api/test': async (req, res, body) => {
    const p = requireProvider(req);
    const model = pickModel(p, body.model);
    const started = Date.now();
    const out = await chat(p, { model, maxTokens: 10, timeoutMs: 30000, messages: [{ role: 'user', content: 'Reply with the single word: ready' }] });
    return { ok: true, model: out.model, latencyMs: Date.now() - started };
  },

  'POST /api/analyze': async (req, res, body) => {
    const question = V.cleanText(body.question, V.LIMITS.question, 'Question');
    const options = V.cleanOptions(body.options);
    const image = V.cleanImage(body.image, config.maxImageBytes);
    const language = V.cleanLanguage(body.language);
    if (!question && !image) throw new V.ValidationError('Enter a question or upload a screenshot.');
    if (options.length === 1) throw new V.ValidationError('Add at least two answer options, or leave them all empty.');
    const p = requireProvider(req);
    const model = pickModel(p, body.model);
    const started = Date.now();
    const out = await chat(p, { model, messages: P.analyzeMessages({ question, options, image, language }), maxTokens: 900, timeoutMs: config.requestTimeoutMs });
    const result = P.parseAnalysis(out.text, { question, options });
    return { ...result, model: out.model, latencyMs: Date.now() - started };
  },

  'POST /api/explain': async (req, res, body) => {
    const question = V.cleanText(body.question, V.LIMITS.question, 'Question');
    const options = V.cleanOptions(body.options);
    const correctIndex = Number(body.correctIndex);
    const chosenIndex = Number.isInteger(body.chosenIndex) ? body.chosenIndex : -1;
    if (!question || options.length < 2 || !Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= options.length) {
      throw new V.ValidationError('A question, at least two options and a valid correct answer are required.');
    }
    const p = requireProvider(req);
    const model = pickModel(p, body.model);
    const out = await chat(p, { model, messages: P.explainMessages({ question, options, correctIndex, chosenIndex, language: V.cleanLanguage(body.language) }), maxTokens: 500, timeoutMs: config.requestTimeoutMs });
    return { explanation: out.text.trim().slice(0, 3000), model: out.model };
  },

  'POST /api/generate': async (req, res, body) => {
    const topic = V.cleanText(body.topic, V.LIMITS.topic, 'Topic');
    if (topic.length < 2) throw new V.ValidationError('Enter a topic for the quiz.');
    const count = Math.max(3, Math.min(10, parseInt(body.count, 10) || 5));
    const difficulty = ['easy', 'medium', 'hard'].includes(body.difficulty) ? body.difficulty : 'medium';
    const p = requireProvider(req);
    const model = pickModel(p, body.model);
    const out = await chat(p, { model, messages: P.generateMessages({ topic, count, difficulty, language: V.cleanLanguage(body.language) }), temperature: 0.7, maxTokens: 2500, timeoutMs: config.requestTimeoutMs });
    return { questions: P.parseGenerated(out.text), model: out.model };
  },
};

const AI_ROUTES = new Set(['POST /api/unlock', 'POST /api/analyze', 'POST /api/explain', 'POST /api/generate', 'POST /api/test', 'GET /api/models']);

async function handleApi(req, res, pathname) {
  const key = `${req.method} ${pathname}`;
  const handler = api[key];
  if (!handler) return sendJson(res, 404, { error: 'Unknown API endpoint.' });

  if (req.method !== 'GET') {
    // CSRF defence: custom header (cannot be sent cross-site without CORS preflight) + Origin check.
    if (req.headers['x-quizgpt'] !== '1') return sendJson(res, 403, { error: 'Forbidden.' });
    const origin = req.headers.origin;
    if (origin) {
      try {
        if (new URL(origin).host !== req.headers.host) return sendJson(res, 403, { error: 'Cross-origin request refused.' });
      } catch {
        return sendJson(res, 403, { error: 'Forbidden.' });
      }
    }
  }
  if (AI_ROUTES.has(key) && rateLimited(req)) {
    return sendJson(res, 429, { error: 'Too many requests. Please wait a minute and try again.', code: 'rate_limited' }, { 'Retry-After': '60' });
  }

  try {
    const body = req.method === 'POST' ? await readJson(req, config.maxBodyBytes) : {};
    const result = await handler(req, res, body);
    sendJson(res, 200, result);
  } catch (err) {
    const status = err.status || 500;
    const known = err instanceof V.ValidationError || err instanceof ProviderError || err.status;
    if (!known) console.error('[api]', key, err);
    sendJson(res, status, { error: known ? err.message : 'Something went wrong on the server.', code: err.code || 'error' });
  }
}

/* ------------------------------- Server --------------------------------- */

function createServer() {
  return http.createServer(async (req, res) => {
    setSecurityHeaders(res);
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch {
      return sendJson(res, 400, { error: 'Bad request' });
    }
    if (url.pathname.startsWith('/api/')) return handleApi(req, res, url.pathname);
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'Method not allowed' });
    try {
      serveStatic(req, res, url.pathname);
    } catch {
      sendJson(res, 400, { error: 'Bad request' });
    }
  });
}

if (require.main === module) {
  const server = createServer();
  server.requestTimeout = 120000;
  server.listen(config.port, config.host, () => {
    const sp = serverProvider();
    console.log(`\n  QuizGPT is running →  http://localhost:${config.port}\n`);
    console.log(sp ? `  AI provider: ${(PRESETS[sp.provider] || PRESETS.custom).label} (server-configured)` : '  AI provider: none on the server — users can connect one in Settings.');
    if (config.isProduction && sp && !config.accessCode) console.warn('  WARNING: a server AI key is set without ACCESS_CODE — anyone with the URL can use it.');
    if (config.accessCode && !config.sessionSecret) console.warn('  NOTE: set SESSION_SECRET so access-code unlocks survive restarts.');
    console.log(`  User keys: ${config.allowUserKeys ? 'allowed (kept in server memory only)' : 'disabled'} · Local providers: ${config.allowLocalProviders ? 'allowed' : 'blocked'}\n`);
  });
}

module.exports = { createServer };
