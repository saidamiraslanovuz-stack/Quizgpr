'use strict';
/** Prompt builders and strict parsers for model output. */
const { ProviderError } = require('./providers');

const LETTERS = 'ABCDEFGH';

function extractJson(text) {
  let t = text.trim();
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(t);
  if (fence) t = fence[1].trim();
  const start = t.search(/[[{]/);
  if (start === -1) throw new ProviderError('bad_format', 'The AI model did not return a structured answer. Try again or choose a stronger model.', 502);
  const open = t[start];
  const close = open === '{' ? '}' : ']';
  const end = t.lastIndexOf(close);
  try {
    return JSON.parse(t.slice(start, end + 1));
  } catch {
    throw new ProviderError('bad_format', 'The AI model returned malformed output. Try again or choose a stronger model.', 502);
  }
}

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function analyzeMessages({ question, options, image, language }) {
  const system = [
    'You are QuizGPT, a precise and honest study tutor.',
    'Your job: work out the most likely correct answer to a quiz question and explain the reasoning so the student learns.',
    'If an image is provided, read the question and answer options from it carefully.',
    'Respond with ONLY a JSON object, no prose, using this exact shape:',
    '{"question": string, "options": string[], "answerIndex": integer, "answer": string, "confidence": integer, "explanation": string}',
    '- "options": the answer options in order (without letter prefixes). Use [] if there are none.',
    '- "answerIndex": 0-based index into "options" of the most likely correct answer, or -1 if there are no options.',
    '- "answer": the correct answer text (for open questions, a short direct answer).',
    '- "confidence": 0-100, your honest certainty. Lower it if the question is ambiguous, unreadable or opinion-based.',
    `- "explanation": 2-4 clear sentences in ${language} explaining why the answer is correct and, briefly, why tempting alternatives are wrong.`,
    'If the question cannot be read or answered, set answerIndex to -1, confidence to 0 and explain the problem in "explanation".',
  ].join('\n');

  let text = '';
  if (question) text += `Question:\n${question}\n\n`;
  if (options.length) text += `Options:\n${options.map((o, i) => `${LETTERS[i]}. ${o}`).join('\n')}\n\n`;
  if (image && !question) text += 'The question is in the attached screenshot.\n';
  else if (image) text += 'A screenshot of the question is also attached for context.\n';
  text += 'Return the JSON object now.';

  const userContent = image ? [{ type: 'text', text }, { type: 'image_url', image_url: { url: image } }] : text;
  return [
    { role: 'system', content: system },
    { role: 'user', content: userContent },
  ];
}

function parseAnalysis(raw, input) {
  const j = extractJson(raw);
  if (!j || typeof j !== 'object' || Array.isArray(j)) {
    throw new ProviderError('bad_format', 'The AI model returned an unexpected format.', 502);
  }
  // Prefer the options the user typed; fall back to what the model read from the image.
  let options = input.options.length ? input.options : Array.isArray(j.options) ? j.options.map((o) => str(String(o), 300).replace(/^[A-H][.)]\s+/, '')).filter(Boolean).slice(0, 8) : [];
  let answerIndex = Number.isInteger(j.answerIndex) ? j.answerIndex : parseInt(j.answerIndex, 10);
  if (!Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex >= options.length) answerIndex = -1;
  // If the model gave an answer string but no valid index, try to match it.
  const answer = str(j.answer, 500);
  if (answerIndex === -1 && answer && options.length) {
    const norm = (s) => s.toLowerCase().replace(/^[a-h][.)]\s*/, '').trim();
    answerIndex = options.findIndex((o) => norm(o) === norm(answer));
  }
  let confidence = Math.round(Number(j.confidence));
  if (!Number.isFinite(confidence)) confidence = 50;
  if (confidence <= 1 && Number(j.confidence) > 0 && Number(j.confidence) <= 1) confidence = Math.round(Number(j.confidence) * 100);
  confidence = Math.max(0, Math.min(100, confidence));

  return {
    question: input.question || str(j.question, 2000),
    options,
    answerIndex,
    answerLetter: answerIndex >= 0 ? LETTERS[answerIndex] : null,
    answer: answerIndex >= 0 ? options[answerIndex] : answer,
    confidence,
    explanation: str(j.explanation, 2500) || 'No explanation was provided by the model.',
  };
}

function explainMessages({ question, options, correctIndex, chosenIndex, language }) {
  const system = `You are QuizGPT, a friendly expert tutor. Explain quiz answers clearly in ${language}. Keep it to 3-5 sentences, plain text, no markdown headings.`;
  let user = `Question: ${question}\nOptions:\n${options.map((o, i) => `${LETTERS[i]}. ${o}`).join('\n')}\n`;
  user += `Correct answer: ${LETTERS[correctIndex]}. ${options[correctIndex]}\n`;
  if (chosenIndex >= 0 && chosenIndex !== correctIndex) {
    user += `The student chose: ${LETTERS[chosenIndex]}. ${options[chosenIndex]}\nExplain why the correct answer is right and gently explain the misconception behind the student's choice. Add one memorable tip.`;
  } else {
    user += 'The student answered correctly. Deepen their understanding with the key concept and one memorable fact or tip.';
  }
  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

function generateMessages({ topic, count, difficulty, language }) {
  const system = [
    'You are QuizGPT, an expert quiz writer for students.',
    'Write accurate multiple-choice questions with exactly 4 options and exactly one unambiguous correct answer.',
    'Respond with ONLY a JSON array, no prose. Each item: {"q": string, "options": [string, string, string, string], "answer": integer 0-3, "explanation": string}.',
    `Write all text in ${language}. Explanations are 1-2 sentences. Vary the position of the correct answer.`,
  ].join('\n');
  const user = `Create ${count} ${difficulty} questions about: ${topic}`;
  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

function parseGenerated(raw) {
  let j = extractJson(raw);
  if (j && !Array.isArray(j) && Array.isArray(j.questions)) j = j.questions;
  if (!Array.isArray(j)) throw new ProviderError('bad_format', 'The AI model did not return a list of questions.', 502);
  const out = [];
  for (const item of j) {
    if (!item || typeof item !== 'object') continue;
    const q = str(item.q || item.question, 500);
    const options = Array.isArray(item.options) ? item.options.map((o) => str(String(o), 200)).filter(Boolean) : [];
    const answer = Number.isInteger(item.answer) ? item.answer : parseInt(item.answer, 10);
    if (!q || options.length < 2 || options.length > 6 || !(answer >= 0 && answer < options.length)) continue;
    out.push({ q, options, answer, explanation: str(item.explanation, 600) });
  }
  if (!out.length) throw new ProviderError('bad_format', 'The AI model returned no usable questions. Try again or choose a stronger model.', 502);
  return out.slice(0, 15);
}

module.exports = { analyzeMessages, parseAnalysis, explainMessages, generateMessages, parseGenerated, extractJson, LETTERS };
