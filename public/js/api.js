// Thin client for the QuizGPT server API. Never handles secrets beyond sending
// a newly-entered key once to the server, which keeps it server-side.

export class ApiError extends Error {
  constructor(message, code, status) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

async function call(method, path, body, signal) {
  let res;
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json', 'X-QuizGPT': '1' } : { 'X-QuizGPT': '1' },
      body: body ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (e) {
    if (e.name === 'AbortError') throw new ApiError('aborted', 'aborted', 0);
    throw new ApiError('offline', 'offline', 0);
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* ignore */
  }
  if (!res.ok) throw new ApiError(data?.error || `HTTP ${res.status}`, data?.code || 'error', res.status);
  return data;
}

export const api = {
  config: () => call('GET', '/api/config'),
  saveConfig: (cfg) => call('POST', '/api/config', cfg),
  unlock: (code) => call('POST', '/api/unlock', { code }),
  lock: () => call('POST', '/api/lock', {}),
  clearConfig: () => call('DELETE', '/api/config'),
  models: () => call('GET', '/api/models'),
  test: (model) => call('POST', '/api/test', { model }),
  analyze: (payload, signal) => call('POST', '/api/analyze', payload, signal),
  explain: (payload, signal) => call('POST', '/api/explain', payload, signal),
  generate: (payload, signal) => call('POST', '/api/generate', payload, signal),
};
