'use strict';
/**
 * A tiny OpenAI-compatible mock used ONLY by the automated tests.
 * It lets the test suite exercise the real request/response pipeline without a paid API.
 * It is never used by the app at runtime.
 */
const http = require('http');

function startMockProvider({ key = 'test-key' } = {}) {
  const calls = [];
  const server = http.createServer((req, res) => {
    const send = (status, obj) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(obj));
    };
    if (req.headers.authorization !== `Bearer ${key}`) return send(401, { error: { message: 'Incorrect API key provided: sk-abcdefghijklmnop' } });
    if (req.method === 'GET' && req.url === '/v1/models') return send(200, { data: [{ id: 'mock-vision' }, { id: 'mock-text' }] });
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') return send(404, { error: { message: 'not found' } });

    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const data = JSON.parse(body);
      calls.push(data);
      const system = data.messages.find((m) => m.role === 'system')?.content || '';
      const user = data.messages.find((m) => m.role === 'user').content;
      const userText = Array.isArray(user) ? user.find((p) => p.type === 'text').text : user;
      const hasImage = Array.isArray(user) && user.some((p) => p.type === 'image_url');
      let content;

      if (data.model === 'broken-model') content = 'I think the answer is probably C but I am not sure.';
      else if (/Reply with the single word/.test(userText)) content = 'ready';
      else if (/quiz writer/.test(system)) {
        content = JSON.stringify([
          { q: 'Which planet is known as the Red Planet?', options: ['Venus', 'Mars', 'Jupiter', 'Saturn'], answer: 1, explanation: 'Iron oxide makes Mars look red.' },
          { q: 'What is H2O?', options: ['Salt', 'Water', 'Oxygen', 'Hydrogen'], answer: 1, explanation: 'Two hydrogens and one oxygen form water.' },
          { q: 'Bad item', options: ['only one'], answer: 0 },
        ]);
      } else if (/friendly expert tutor/.test(system)) content = 'Paris has been the capital of France for centuries. Tip: think of the Eiffel Tower.';
      else if (/capital of France/i.test(userText)) {
        content = '```json\n' + JSON.stringify({ question: 'What is the capital of France?', options: ['Berlin', 'Madrid', 'Paris', 'Rome'], answerIndex: 2, answer: 'Paris', confidence: 98, explanation: 'Paris is the capital city of France.' }) + '\n```';
      } else if (hasImage) {
        content = JSON.stringify({ question: 'What is 2 + 2?', options: ['A. 3', 'B. 4', 'C. 5', 'D. 6'], answerIndex: 1, answer: '4', confidence: 0.95, explanation: 'Two plus two equals four.' });
      } else {
        content = JSON.stringify({ question: userText, options: [], answerIndex: -1, answer: '42', confidence: 40, explanation: 'Generic mock answer.' });
      }
      send(200, { id: 'mock', model: data.model, choices: [{ index: 0, message: { role: 'assistant', content } }] });
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, calls, url: `http://127.0.0.1:${server.address().port}/v1` })));
}

module.exports = { startMockProvider };

if (require.main === module) {
  startMockProvider().then(({ url }) => console.log('Mock OpenAI-compatible provider at', url, '(key: test-key)'));
}
