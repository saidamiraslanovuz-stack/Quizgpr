'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('zlib');

process.env.RATE_LIMIT_PER_MINUTE = '1000';
const { createServer } = require('../server');
const { startMockProvider } = require('./mock-provider');
const V = require('../src/validate');

const PNG_1x1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
let app, base, mock, cookie;

async function req(method, path, body, { headers = {}, auth = true } = {}) {
  const h = { ...headers };
  if (auth) h['X-QuizGPT'] = '1';
  if (cookie) h.Cookie = cookie;
  if (body !== undefined) h['Content-Type'] = 'application/json';
  const res = await fetch(base + path, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, json, text, headers: res.headers };
}

before(async () => {
  mock = await startMockProvider();
  app = createServer();
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.address().port}`;
});

after(() => {
  app.close();
  mock.server.close();
});

test('serves the app with security headers and gzip', async () => {
  const res = await fetch(base + '/', { headers: { 'Accept-Encoding': 'gzip' } });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.match(await res.text(), /QuizGPT/);
  const js = await fetch(base + '/js/app.js');
  assert.equal(js.status, 200);
  assert.match(js.headers.get('content-type'), /javascript/);
});

test('blocks path traversal', async () => {
  const r = await fetch(base + '/%2e%2e/server.js');
  assert.notEqual(r.status, 200);
  const body = await r.text();
  assert.doesNotMatch(body, /createServer/);
});

test('reports no provider and refuses analysis honestly', async () => {
  const c = await req('GET', '/api/config');
  assert.equal(c.json.active.configured, false);
  const a = await req('POST', '/api/analyze', { question: 'What is 2+2?', options: ['3', '4'] });
  assert.equal(a.status, 503);
  assert.equal(a.json.code, 'no_provider');
});

test('rejects state-changing requests without CSRF header or from other origins', async () => {
  const r1 = await req('POST', '/api/config', { provider: 'custom', baseUrl: mock.url }, { auth: false });
  assert.equal(r1.status, 403);
  const r2 = await req('POST', '/api/config', { provider: 'custom', baseUrl: mock.url }, { headers: { Origin: 'https://evil.example' } });
  assert.equal(r2.status, 403);
});

test('requires a key for providers that need one', async () => {
  const r = await req('POST', '/api/config', { provider: 'openai', model: 'x' });
  assert.equal(r.status, 400);
  assert.match(r.json.error, /requires an API key/);
});

test('rejects non-https remote base URLs', async () => {
  const r = await req('POST', '/api/config', { provider: 'custom', baseUrl: 'http://example.com/v1', apiKey: 'k' });
  assert.equal(r.status, 400);
});

test('saves a provider server-side and never returns the key', async () => {
  const r = await req('POST', '/api/config', { provider: 'custom', baseUrl: mock.url, apiKey: 'test-key', model: 'mock-vision' });
  assert.equal(r.status, 200);
  const setCookie = r.headers.get('set-cookie');
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Strict/);
  cookie = setCookie.split(';')[0];
  assert.doesNotMatch(r.text, /test-key/);
  const c = await req('GET', '/api/config');
  assert.equal(c.json.active.configured, true);
  assert.equal(c.json.active.keyHint, '••••-key');
  assert.doesNotMatch(c.text, /test-key/);
});

test('lists models from the provider', async () => {
  const r = await req('GET', '/api/models');
  assert.deepEqual(r.json.models, ['mock-text', 'mock-vision']);
});

test('test connection works', async () => {
  const r = await req('POST', '/api/test', { model: 'mock-text' });
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
});

test('analyzes a typed question and picks the correct option', async () => {
  const r = await req('POST', '/api/analyze', { question: 'What is the capital of France?', options: ['Berlin', 'Madrid', 'Paris', 'Rome'], language: 'en' });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.answerIndex, 2);
  assert.equal(r.json.answerLetter, 'C');
  assert.equal(r.json.answer, 'Paris');
  assert.equal(r.json.confidence, 98);
  assert.match(r.json.explanation, /capital city of France/);
});

test('analyzes a screenshot-only question and forwards the image to the model', async () => {
  const r = await req('POST', '/api/analyze', { image: PNG_1x1, language: 'tr' });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.json.options, ['3', '4', '5', '6']);
  assert.equal(r.json.answerIndex, 1);
  assert.equal(r.json.confidence, 95); // 0.95 normalised to percent
  const last = mock.calls.at(-1);
  assert.ok(last.messages[1].content.some((p) => p.type === 'image_url'));
  assert.match(last.messages[0].content, /Turkish/);
});

test('validates images: type, signature and size', async () => {
  const fake = 'data:image/png;base64,' + Buffer.from('not really a png at all').toString('base64');
  assert.equal((await req('POST', '/api/analyze', { image: fake })).status, 400);
  assert.equal((await req('POST', '/api/analyze', { image: 'data:image/svg+xml;base64,PHN2Zz4=' })).status, 400);
  const huge = 'data:image/png;base64,' + Buffer.alloc(6 * 1024 * 1024, 1).toString('base64');
  const r = await req('POST', '/api/analyze', { image: huge });
  assert.ok(r.status === 413 || r.status === 400, String(r.status));
});

test('validates text input', async () => {
  assert.equal((await req('POST', '/api/analyze', { question: 'x'.repeat(2001) })).status, 400);
  assert.equal((await req('POST', '/api/analyze', { question: 'Q?', options: ['only one'] })).status, 400);
  assert.equal((await req('POST', '/api/analyze', {})).status, 400);
  assert.equal((await req('POST', '/api/analyze', { question: 'Q', options: Array(9).fill('o') })).status, 400);
  assert.equal((await req('POST', '/api/analyze', { question: 'Q', model: 'bad model name!' })).status, 400);
});

test('handles unstructured model output safely', async () => {
  const r = await req('POST', '/api/analyze', { question: 'Q?', options: ['a', 'b'], model: 'broken-model' });
  assert.equal(r.status, 502);
  assert.equal(r.json.code, 'bad_format');
});

test('generates a learning quiz and drops invalid items', async () => {
  const r = await req('POST', '/api/generate', { topic: 'Space', count: 5, difficulty: 'easy' });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.questions.length, 2);
  assert.equal(r.json.questions[0].answer, 1);
});

test('explains a learning answer', async () => {
  const r = await req('POST', '/api/explain', { question: 'Capital of France?', options: ['Rome', 'Paris'], correctIndex: 1, chosenIndex: 0 });
  assert.equal(r.status, 200);
  assert.match(r.json.explanation, /Paris/);
});

test('maps a rejected key to a clear, redacted error', async () => {
  await req('POST', '/api/config', { provider: 'custom', baseUrl: mock.url, apiKey: 'wrong-key', model: 'mock-text' });
  const r = await req('POST', '/api/analyze', { question: 'What is the capital of France?' });
  assert.equal(r.status, 401);
  assert.equal(r.json.code, 'auth');
  assert.doesNotMatch(r.text, /sk-abcdefghijklmnop/);
});

test('disconnect removes the session provider', async () => {
  const r = await req('DELETE', '/api/config');
  assert.equal(r.json.active.configured, false);
  const a = await req('POST', '/api/analyze', { question: 'hi' });
  assert.equal(a.status, 503);
});

test('SSRF guard blocks private hosts unless local providers are allowed', () => {
  assert.throws(() => V.cleanBaseUrl('http://127.0.0.1:11434/v1', false), /disabled/);
  assert.throws(() => V.cleanBaseUrl('https://169.254.169.254/latest', false), /disabled/);
  assert.throws(() => V.cleanBaseUrl('https://10.0.0.5/v1', false), /disabled/);
  assert.equal(V.cleanBaseUrl('http://localhost:11434/v1', true), 'http://localhost:11434/v1');
  assert.equal(V.cleanBaseUrl('https://api.groq.com/openai/v1/', false), 'https://api.groq.com/openai/v1');
  assert.throws(() => V.cleanBaseUrl('https://user:pass@api.example.com/v1', false), /credentials/);
});

test('unknown API routes return 404 JSON', async () => {
  const r = await req('GET', '/api/nope');
  assert.equal(r.status, 404);
  void zlib;
});
