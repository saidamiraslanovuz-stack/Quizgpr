# QuizGPT

**Your intelligent AI quiz companion.** QuizGPT helps students understand quiz questions, analyze answer options and learn faster.

> QuizGPT is an independent product and is not affiliated with Kahoot!, Quizizz, OpenAI or any other quiz platform.

## Features

- **AI Question Analyzer**: upload or paste a screenshot, and/or type a question with up to 8 options. You get the most likely answer highlighted in green, a confidence ring, an explanation, a copy button and a Next question button.
- **Learning Mode**: 48 built-in practice questions in 6 categories that work offline with no AI. You get correct/incorrect feedback, a score, a review of every answer and a list of past quizzes. With a provider connected, you also get **AI explanations** and an **AI quiz generator** for any topic.
- **History** is saved on this device. You can search it, reopen a question, delete one item or clear everything.
- **Settings**: three themes (Midnight, Deep Navy, Light), English/Türkçe, answer delay, Silent Mode, model selection, API configuration and data controls.
- **Account**: a local profile (name and avatar) and export/import of your data as JSON. No sign-up.
- **Usage statistics**: questions analyzed, average confidence, quizzes taken, accuracy and a 7-day activity chart.
- **Responsive** on iPhone, iPad (portrait and landscape) and desktop. Phones get a bottom tab bar and a drawer, iPads an icon rail. Tap targets are large and inputs don't trigger Safari's zoom. It can be installed to the home screen.

## Run it

You need **Node.js 18.17 or newer** and nothing else. There are **zero npm dependencies**.

```bash
cd quizgpt
npm start            # → http://localhost:3000
```

Open it from another device on the same Wi-Fi (an iPad, say) at `http://<your-computer-ip>:3000`.

## Connect an AI provider

QuizGPT never pretends to answer. Until you connect a provider, it shows a clear "No AI provider connected" message. Open **Settings → API configuration**, pick a provider, then press **Save & test**.

| Provider | Cost | Notes |
|---|---|---|
| **Ollama** (local) | **Free** | Install from ollama.com, then run `ollama pull llama3.2-vision`. Runs on your computer. Base URL `http://localhost:11434/v1`, no key needed. |
| Google Gemini | Free tier with rate limits, paid beyond it | Get a key at Google AI Studio |
| Groq | Free tier with rate limits, paid beyond it | Get a key at console.groq.com |
| OpenRouter | Some models free (rate-limited), others paid | Free model ids end in `:free` |
| OpenAI | **Paid** per request | Needs a funded account |
| Custom | Depends on the provider | Any OpenAI-compatible `/v1` endpoint |

Free tiers and prices are set by each provider and can change, so check their pricing pages. QuizGPT never turns on a paid service by itself.

**For screenshots, pick a vision-capable model.** Text-only models can still answer typed questions.

You can also set the provider for everyone on the server with environment variables (`AI_PROVIDER`, `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`). See `.env.example`.

## Security

- **API keys never reach the browser.** A key you type is sent once to the QuizGPT server and kept only in its memory for your session (12 h by default), linked to an HttpOnly, SameSite=Strict cookie. It is never written to localStorage or the page, and only the last 4 characters are ever shown back. Restarting the server clears it.
- All AI calls go through the server endpoints (`/api/analyze`, `/api/explain`, `/api/generate`).
- **Input validation**: length limits, at most 8 options and a model-name whitelist. Images must be PNG/JPEG/WebP/GIF, are checked by their actual file signature, and are limited to 5 MB. The browser also shrinks images and strips their metadata before upload.
- CSRF protection (a custom header plus an Origin check), per-IP rate limiting, strict Content-Security-Policy and security headers, and path-traversal protection.
- **SSRF guard**: provider URLs must use https. Localhost and private networks (needed for Ollama) are allowed in development and blocked when `NODE_ENV=production`, unless you set `ALLOW_LOCAL_PROVIDERS=true`.
- Error messages are safe: provider errors are mapped to clear text and any key fragments are redacted.
- QuizGPT only analyzes what you type or upload. It does not read other tabs or apps, and it does not intercept game traffic.

## Deploy publicly (free) on Render

The repository includes a `render.yaml` Blueprint for a **Free** Render web service. Render's free web services need no credit card and get an HTTPS `*.onrender.com` URL.

1. Push this project to a GitHub repository.
2. In Render: **New → Blueprint** (or **New → Web Service**), then pick the repository. Use build command `npm install --omit=dev`, start command `npm start` and instance type **Free**.
3. The blueprint sets `NODE_ENV=production`, `TRUST_PROXY=true` and `ALLOW_LOCAL_PROVIDERS=false`, and generates a random `SESSION_SECRET`.

**Free-tier behaviour:** the service sleeps after 15 minutes without visits, and the first visit after that takes up to about a minute to wake it. Waking up clears any API key a visitor entered in Settings, because those are kept only in server memory.

**Recommended: a shared key for your own devices.** In the Render dashboard → *Environment*, set:

| Variable | Example | Purpose |
|---|---|---|
| `AI_PROVIDER` | `gemini` | `gemini`, `groq`, `openrouter`, `openai` or `custom` |
| `AI_API_KEY` | *(your key)* | Stored only in Render, never in the repository or the browser |
| `AI_MODEL` | `gemini-2.5-flash` | A vision-capable model, so screenshots work |
| `ACCESS_CODE` | *(a passphrase you choose)* | Required, so strangers can't use your key |

On each device, open **Settings → API configuration** once and enter the access code. The device stays unlocked for 30 days through a signed, HttpOnly cookie that survives restarts and sleep. Visitors without the code can still use their own key, or see a clear "No AI provider connected" message.

Ollama can't be used on a hosted server, because it runs on your own computer. The option is disabled there.

## Tests

```bash
npm test                                 # 26 API/security/production tests + translation check
node test/mock-provider.js               # mock OpenAI-compatible provider (key: test-key), for testing only
python3 test/e2e.py http://localhost:3000 <mock-url> question.png ./shots   # Playwright, desktop/iPad/iPhone
```

## Project layout

```
server.js            HTTP server, static files, API routes
src/config.js        environment configuration (+ tiny .env loader)
src/providers.js     modular OpenAI-compatible provider layer and presets
src/prompts.js       prompts + strict parsing of model output
src/validate.js      input, image and URL validation (SSRF guard)
src/sessions.js      in-memory session store for user keys
public/              the web app (vanilla JS modules, no build step)
test/                API tests, mock provider, end-to-end browser test
```
