'use strict';
// Tests production ("hosted") mode: shared server key protected by an access code.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startMockProvider } = require('./mock-provider');

let app, base, mock;
async function req(method, path, body, cookie) {
  const h = { 'X-QuizGPT': '1' };
  if (cookie) h.Cookie = cookie;
  if (body !== undefined) h['Content-Type'] = 'application/json';
  const r = await fetch(base + path, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null), headers: r.headers };
}

before(async () => {
  mock = await startMockProvider();
  Object.assign(process.env, {
    NODE_ENV: 'production', AI_PROVIDER: 'custom', AI_BASE_URL: mock.url, AI_API_KEY: 'test-key', AI_MODEL: 'mock-vision',
    ACCESS_CODE: 'open-sesame', SESSION_SECRET: 'x'.repeat(40), RATE_LIMIT_PER_MINUTE: '1000',
  });
  const { createServer } = require('../server');
  app = createServer();
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.address().port}`;
});
after(() => { app.close(); mock.server.close(); });

test('hosted config hides Ollama and reports the locked shared provider', async () => {
  const c = await req('GET', '/api/config');
  assert.equal(c.json.hosted, true);
  assert.equal(c.json.presets.find((p) => p.id === 'ollama').available, false);
  assert.equal(c.json.serverLocked, true);
  assert.equal(c.json.active.configured, false);
  assert.ok(c.headers.get('strict-transport-security'));
});

test('shared key cannot be used without the access code', async () => {
  const r = await req('POST', '/api/analyze', { question: 'What is the capital of France?' });
  assert.equal(r.status, 503);
  assert.match(r.json.error, /access code/);
});

test('wrong access code is refused', async () => {
  const r = await req('POST', '/api/unlock', { code: 'nope' });
  assert.equal(r.status, 401);
});

test('correct code unlocks with a secure HttpOnly cookie, then analysis works', async () => {
  const r = await req('POST', '/api/unlock', { code: 'open-sesame' });
  assert.equal(r.status, 200);
  const sc = r.headers.get('set-cookie');
  assert.match(sc, /HttpOnly/); assert.match(sc, /Secure/); assert.match(sc, /SameSite=Strict/);
  assert.doesNotMatch(sc, /open-sesame|test-key/);
  const cookie = sc.split(';')[0];
  const a = await req('POST', '/api/analyze', { question: 'What is the capital of France?', options: ['Berlin', 'Madrid', 'Paris', 'Rome'] }, cookie);
  assert.equal(a.status, 200);
  assert.equal(a.json.answerIndex, 2);
  const c = await req('GET', '/api/config', undefined, cookie);
  assert.equal(c.json.active.source, 'server');
  assert.equal(c.json.serverLocked, false);
});

test('forged access cookie is rejected', async () => {
  const r = await req('POST', '/api/analyze', { question: 'Q?' }, 'qg_access=forged');
  assert.equal(r.status, 503);
});

test('local provider URLs are blocked in production (SSRF guard)', async () => {
  const r = await req('POST', '/api/config', { provider: 'custom', baseUrl: 'http://127.0.0.1:11434/v1', model: 'x' });
  assert.equal(r.status, 400);
});
