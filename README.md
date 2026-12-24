# n8n content pipeline with LLM failover

An importable n8n workflow that drafts an article with one language model, switches to a second provider when the first gives no usable answer, and posts the result to a test endpoint.

```mermaid
flowchart LR
    A["Schedule Trigger"] --> B["Keyword Queue"]
    B --> C["Generate Article - Primary (Groq)"]
    C --> D{"IF Primary Failed?"}
    D -- true --> E["Fallback - Gemini"]
    D -- false --> F["Normalize LLM Output"]
    E --> F
    F --> G["SEO Package"]
    G --> H["Publish to WordPress (mock)"]
    G --> I["Publish to WordPress (real), disabled"]
    H --> J["Run Log"]
```

## Run it

Start n8n (`npx n8n`, Node.js 24 or newer), choose **From file**, pick `workflow.json` and execute it. No API keys are needed: without them no model is called, and a labelled sample article takes its place. See [SETUP.md](SETUP.md).

The **Run Log** node should then report this (shortened):

```json
{
  "status": "mock_published",
  "keyword": "how large language models generate text",
  "focus_keyword": "large language models generate",
  "word_count": 121,
  "provider_used": "demo (no usable model output)",
  "demo_mode": true
}
```

## How it works

- **Keyword Queue** holds three sample rows.
- The primary call uses Groq `openai/gpt-oss-120b` and continues on error.
- **IF Primary Failed?** goes to Gemini `gemini-3.5-flash-lite` after an error, an empty reply, broken JSON or a blank article.
- **SEO Package** builds a slug, meta description, focus keyword, word count and Article schema.
- The mock node posts to `httpbin.org`, which echoes the request. The WordPress node is off. When you enable it, every article arrives as a draft.

## Limits

- It has not been run with real Groq, Gemini or WordPress keys. The tests use stand-ins, and the WordPress node stays off.
- Nothing marks a keyword as used, so every run picks the same one.
- It checks that there is an article, not whether the article is good. Read the drafts.
- The WordPress node sends the title, text and slug. The meta description, focus keyword and Article schema are built but not sent.
- **Run Log** reports on the test endpoint only, not on WordPress. **Failure Alert** is not connected.

## Background

This rebuilds one pattern from a Python WordPress publisher I ran, which fell back from Groq to four NVIDIA NIM models and then Gemini. It published 856 posts with no failed publishes, 241 of them during a 41-day run while I was away and a teammate kept confirming keywords. Its last post was in July 2026.

## Tests

```
node scripts/check-workflow.js
node scripts/run-in-n8n.js
```

The first checks the JSON, the connections and the Code nodes, looks for stored keys and credentials, and makes sure that nothing can publish by itself.

The second needs n8n installed (`npm install --global n8n`). It runs the workflow there, started by hand instead of by the schedule, with a small local server standing in for Groq, Gemini and httpbin. It checks seven cases: a fresh n8n without keys, both keys refused, the primary answering, and four kinds of bad reply. GitHub runs both after every push.

MIT licence, see [LICENSE](LICENSE).
