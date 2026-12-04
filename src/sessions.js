'use strict';
/**
 * Server-side, in-memory session store for user-provided AI credentials.
 * The browser only holds an opaque, HttpOnly session cookie — never the key itself.
 * Sessions expire after SESSION_TTL_HOURS and are wiped when the server restarts.
 */
const crypto = require('crypto');

const COOKIE = 'qg_sid';

class SessionStore {
  constructor(ttlMs) {
    this.ttlMs = ttlMs;
    this.map = new Map();
    this.timer = setInterval(() => this.sweep(), 10 * 60 * 1000);
    this.timer.unref();
  }

  sweep() {
    const now = Date.now();
    for (const [id, s] of this.map) if (s.expires < now) this.map.delete(id);
  }

  get(id) {
    if (!id) return null;
    const s = this.map.get(id);
    if (!s) return null;
    if (s.expires < Date.now()) {
      this.map.delete(id);
      return null;
    }
    return s;
  }

  create() {
    const id = crypto.randomBytes(32).toString('base64url');
    const s = { id, provider: null, expires: Date.now() + this.ttlMs };
    this.map.set(id, s);
    return s;
  }

  destroy(id) {
    this.map.delete(id);
  }
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i === -1) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function sessionCookie(id, { secure, maxAgeSec }) {
  return [`${COOKIE}=${id}`, 'Path=/api', 'HttpOnly', 'SameSite=Strict', `Max-Age=${maxAgeSec}`, secure ? 'Secure' : ''].filter(Boolean).join('; ');
}

module.exports = { SessionStore, parseCookies, sessionCookie, COOKIE };
