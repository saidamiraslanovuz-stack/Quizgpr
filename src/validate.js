'use strict';
const net = require('net');

class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
    this.code = 'invalid_input';
  }
}

const LIMITS = {
  question: 2000,
  option: 300,
  options: 8,
  model: 120,
  apiKey: 400,
  baseUrl: 300,
  topic: 120,
};

function cleanText(value, max, field) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new ValidationError(`${field} must be text.`);
  // Strip control characters except newlines and tabs.
  const v = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (v.length > max) throw new ValidationError(`${field} is too long (max ${max} characters).`);
  return v;
}

function cleanOptions(list) {
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list)) throw new ValidationError('Options must be a list.');
  if (list.length > LIMITS.options) throw new ValidationError(`At most ${LIMITS.options} answer options are allowed.`);
  return list.map((o, i) => cleanText(o, LIMITS.option, `Option ${i + 1}`)).filter(Boolean);
}

const IMAGE_SIGNATURES = {
  'image/png': (b) => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  'image/jpeg': (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/webp': (b) => b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP',
  'image/gif': (b) => b.length > 6 && b.toString('ascii', 0, 3) === 'GIF',
};

/** Validates a base64 data URL image: allowed type, real file signature, size limit. */
function cleanImage(value, maxBytes) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw new ValidationError('Image must be a data URL.');
  const m = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/.exec(value);
  if (!m) throw new ValidationError('Unsupported image. Use PNG, JPEG, WebP or GIF.');
  const mime = m[1];
  const b64 = m[2].replace(/\s/g, '');
  const approxBytes = Math.floor((b64.length * 3) / 4);
  if (approxBytes > maxBytes) {
    throw new ValidationError(`Image is too large (max ${Math.round(maxBytes / 1024 / 1024)} MB).`);
  }
  const buf = Buffer.from(b64, 'base64');
  if (!IMAGE_SIGNATURES[mime](buf)) throw new ValidationError('The file content does not match its image type.');
  return `data:${mime};base64,${b64}`;
}

function cleanModel(value) {
  const v = cleanText(value, LIMITS.model, 'Model');
  if (v && !/^[\w.:/@+-]+$/.test(v)) throw new ValidationError('Model name contains unsupported characters.');
  return v;
}

function isPrivateHost(hostname) {
  const h = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (net.isIPv4(h)) {
    const [a, b] = h.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  if (net.isIPv6(h)) {
    return h === '::1' || h === '::' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80') || h.startsWith('::ffff:');
  }
  return false;
}

/** Validates a provider base URL and blocks private-network targets unless allowed (SSRF guard). */
function cleanBaseUrl(value, allowLocal) {
  const v = cleanText(value, LIMITS.baseUrl, 'Base URL');
  if (!v) throw new ValidationError('A base URL is required for this provider.');
  let url;
  try {
    url = new URL(v);
  } catch {
    throw new ValidationError('Base URL is not a valid URL.');
  }
  if (url.username || url.password) throw new ValidationError('Base URL must not contain credentials.');
  if (url.search || url.hash) throw new ValidationError('Base URL must not contain a query string.');
  const priv = isPrivateHost(url.hostname);
  if (priv && !allowLocal) {
    throw new ValidationError('Local and private-network providers are disabled on this server (set ALLOW_LOCAL_PROVIDERS=true to enable).');
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && priv)) {
    throw new ValidationError('Base URL must use https:// (plain http is only allowed for local providers like Ollama).');
  }
  return url.toString().replace(/\/+$/, '');
}

function cleanLanguage(value) {
  const allowed = { en: 'English', tr: 'Turkish' };
  return allowed[value] || 'English';
}

module.exports = { ValidationError, LIMITS, cleanText, cleanOptions, cleanImage, cleanModel, cleanBaseUrl, cleanLanguage, isPrivateHost };
