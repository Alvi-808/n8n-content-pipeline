# n8n content pipeline with LLM failover

An importable n8n workflow that drafts an article with one language model, switches to a second provider when the first gives no answer, and posts the result to a test endpoint.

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

Start n8n (`npx n8n`, Node.js 24 or newer), choose **Import from File**, pick `workflow.json` and execute it. No API keys are needed: both model calls fail, and a labelled sample article takes their place. See [SETUP.md](SETUP.md).

The **Run Log** node should then report this (shortened):

```json
{
  "status": "published",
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
- **IF Primary Failed?** sends a reply with no `choices` to Gemini `gemini-3.5-flash-lite`.
- **SEO Package** builds a slug, meta description, focus keyword, word count and Article schema.
- The mock node posts to `httpbin.org`, which echoes the request. The WordPress node is off until you add a credential.

## Limits

- It has not been run with real Groq, Gemini or WordPress keys. The tests use stand-ins, and the WordPress node stays off.
- Nothing marks a keyword as used, so every run picks the same one.
- A primary reply that is not valid JSON does not reach Gemini; you get the sample article.
- With WordPress enabled, sample articles are created as drafts and real ones are published without review.
- Article schema is built but not sent. **Failure Alert** is not connected.
- The run log goes to the node output and console only.

## Background

This rebuilds one pattern from a Python WordPress publisher I ran, which fell back from Groq to four NVIDIA NIM models and then Gemini. It published 856 posts with no failed publishes, 241 of them during a 41-day run while I was away and a teammate kept confirming keywords. Its last post was in July 2026.

## Tests

```
node scripts/check-workflow.js
node scripts/run-in-n8n.js
```

The first checks the JSON, the connections, the failover path, and that no keys or credentials are stored.

The second needs n8n installed (`npm install --global n8n`). It runs the workflow in it, with a small local server standing in for Groq, Gemini and httpbin, and checks three cases: no keys, the primary answers, and the primary is down so Gemini answers. GitHub runs both after every push.

MIT licence, see [LICENSE](LICENSE).
