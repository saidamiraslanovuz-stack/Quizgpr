'use strict';
/**
 * Modular AI provider layer.
 * Every provider below speaks the OpenAI-compatible Chat Completions API,
 * so one client handles all of them. Add a provider by adding a preset.
 */

const PRESETS = {
  openai: {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    needsKey: true,
    cost: 'Paid, billed per token by OpenAI.',
  },
  gemini: {
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    needsKey: true,
    cost: 'Free tier with rate limits; paid beyond it.',
  },
  groq: {
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    needsKey: true,
    cost: 'Free tier with rate limits; paid beyond it.',
  },
  openrouter: {
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    needsKey: true,
    cost: 'Some models free (rate-limited); others billed per token.',
  },
  ollama: {
    label: 'Ollama (local, free)',
    baseUrl: 'http://localhost:11434/v1',
    needsKey: false,
    cost: 'Free. Runs on your own computer.',
  },
  custom: {
    label: 'Custom OpenAI-compatible',
    baseUrl: '',
    needsKey: false,
    cost: 'Depends on the provider.',
  },
};

class ProviderError extends Error {
  constructor(code, message, status = 502) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function joinUrl(base, suffix) {
  return base.replace(/\/+$/, '') + suffix;
}

async function request(cfg, path, { method = 'GET', body, timeoutMs }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const headers = { Accept: 'application/json' };
  if (body) headers['Content-Type'] = 'application/json';
  if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
  if (/openrouter\.ai/.test(cfg.baseUrl)) {
    headers['X-Title'] = 'QuizGPT';
  }
  let res;
  try {
    res = await fetch(joinUrl(cfg.baseUrl, path), {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
      redirect: 'error',
    });
  } catch (err) {
    clearTimeout(timer);
    if (err.name === 'AbortError') {
      throw new ProviderError('timeout', 'The AI provider took too long to respond. Try again or pick a faster model.', 504);
    }
    throw new ProviderError('unreachable', 'Could not reach the AI provider. Check the base URL and that the service is running.', 502);
  }
  clearTimeout(timer);

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON body */
  }

  if (!res.ok) {
    const providerMsg = (data && (data.error?.message || data.message || data.error)) || '';
    const safeDetail = typeof providerMsg === 'string' ? providerMsg.replace(/(sk|gsk|AIza)[-_A-Za-z0-9]{8,}/g, '[redacted]').slice(0, 240) : '';
    if (res.status === 401 || res.status === 403) {
      throw new ProviderError('auth', 'The AI provider rejected the API key. Check it in Settings → API configuration.', 401);
    }
    if (res.status === 404) {
      throw new ProviderError('not_found', `Model or endpoint not found at the provider.${safeDetail ? ' ' + safeDetail : ''}`, 400);
    }
    if (res.status === 429) {
      throw new ProviderError('rate_limited', 'The AI provider is rate-limiting requests or your quota is used up. Wait a moment and try again.', 429);
    }
    if (res.status === 400 || res.status === 422) {
      throw new ProviderError('bad_request', `The provider refused the request.${safeDetail ? ' ' + safeDetail : ''}`, 400);
    }
    throw new ProviderError('provider_error', `The AI provider returned an error (${res.status}).`, 502);
  }
  if (!data) throw new ProviderError('bad_response', 'The AI provider returned an unreadable response.', 502);
  return data;
}

async function chat(cfg, { messages, model, temperature = 0.2, maxTokens = 900, timeoutMs }) {
  const data = await request(cfg, '/chat/completions', {
    method: 'POST',
    timeoutMs,
    body: { model: model || cfg.model, messages, temperature, max_tokens: maxTokens },
  });
  const content = data.choices?.[0]?.message?.content;
  const text = Array.isArray(content) ? content.map((p) => p.text || '').join('') : content;
  if (typeof text !== 'string' || !text.trim()) {
    throw new ProviderError('empty', 'The AI model returned an empty answer. Try again or choose another model.', 502);
  }
  return { text, model: data.model || model || cfg.model };
}

async function listModels(cfg, timeoutMs) {
  const data = await request(cfg, '/models', { timeoutMs });
  const list = Array.isArray(data.data) ? data.data : Array.isArray(data.models) ? data.models : [];
  return list
    .map((m) => (typeof m === 'string' ? m : m.id || m.name))
    .filter((id) => typeof id === 'string' && id.length < 200)
    .map((id) => id.replace(/^models\//, ''))
    .sort((a, b) => a.localeCompare(b))
    .slice(0, 400);
}

function publicPresets(allowLocal = true) {
  return Object.entries(PRESETS).map(([id, p]) => ({ id, label: p.label, baseUrl: p.baseUrl, needsKey: p.needsKey, cost: p.cost, available: id !== 'ollama' || allowLocal }));
}

module.exports = { PRESETS, ProviderError, chat, listModels, publicPresets };
