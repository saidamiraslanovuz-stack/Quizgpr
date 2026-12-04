'use strict';
/**
 * Runtime configuration, read once from environment variables.
 * A tiny .env loader is included so the app runs with zero dependencies.
 */
const fs = require('fs');
const path = require('path');

function loadDotEnv(file) {
  if (!fs.existsSync(file)) return;
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadDotEnv(path.join(__dirname, '..', '.env'));

const bool = (v, d) => (v === undefined || v === '' ? d : /^(1|true|yes|on)$/i.test(String(v)));
const int = (v, d) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : d;
};

const isProduction = process.env.NODE_ENV === 'production';

module.exports = {
  port: int(process.env.PORT, 3000),
  host: process.env.HOST || '0.0.0.0',
  isProduction,

  // Optional server-wide AI provider (operator-managed, never sent to the browser).
  server: {
    provider: process.env.AI_PROVIDER || 'custom',
    baseUrl: (process.env.AI_BASE_URL || '').trim(),
    apiKey: (process.env.AI_API_KEY || '').trim(),
    model: (process.env.AI_MODEL || '').trim(),
  },

  // Optional access code that protects the server-configured provider on a public deployment,
  // so strangers cannot spend the operator's AI quota. Unlocking sets a signed, HttpOnly cookie.
  accessCode: (process.env.ACCESS_CODE || '').trim(),
  // Secret used to sign the access cookie. Set it so unlocks survive restarts.
  sessionSecret: (process.env.SESSION_SECRET || '').trim(),

  // Whether visitors may connect their own provider/key for their session.
  allowUserKeys: bool(process.env.ALLOW_USER_KEYS, true),
  // Whether user-supplied base URLs may point at localhost / private networks (e.g. Ollama).
  // Defaults to on for local development, off in production to prevent SSRF.
  allowLocalProviders: bool(process.env.ALLOW_LOCAL_PROVIDERS, !isProduction),

  maxImageBytes: int(process.env.MAX_IMAGE_MB, 5) * 1024 * 1024,
  maxBodyBytes: (int(process.env.MAX_IMAGE_MB, 5) * 1024 * 1024 * 4) / 3 + 256 * 1024,
  rateLimitPerMinute: int(process.env.RATE_LIMIT_PER_MINUTE, 30),
  requestTimeoutMs: int(process.env.AI_TIMEOUT_MS, 90000),
  sessionTtlMs: int(process.env.SESSION_TTL_HOURS, 12) * 60 * 60 * 1000,
  trustProxy: bool(process.env.TRUST_PROXY, false),
};
