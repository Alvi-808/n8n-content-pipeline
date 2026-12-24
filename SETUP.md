# Setup

You need [Node.js](https://nodejs.org) 24 or newer (the requirement of n8n 2.50.19, checked December 2026). No API keys are needed for the demo.

## Run the demo

1. Start n8n. The first run downloads it, which is large and takes a while.

   ```
   npx n8n
   ```

2. Open http://localhost:5678 and create the local owner account if asked.
3. Create a new workflow, open the menu at the top right, choose **Import from File** and pick `workflow.json`.
4. Click **Execute workflow**, then open the **Run Log** node.

The mock publish target is `httpbin.org`, so that step needs internet access. If it cannot be reached, the run log says `publish_failed`.

## Use real models (optional)

The two model nodes read `$env.GROQ_API_KEY` and `$env.GEMINI_API_KEY`. n8n can block environment access from workflows, so allow it explicitly when you start it.

PowerShell:

```powershell
$env:N8N_BLOCK_ENV_ACCESS_IN_NODE = "false"
$env:GROQ_API_KEY = "your Groq key"
$env:GEMINI_API_KEY = "your Gemini key"
npx n8n
```

bash:

```bash
N8N_BLOCK_ENV_ACCESS_IN_NODE=false GROQ_API_KEY="your Groq key" GEMINI_API_KEY="your Gemini key" npx n8n
```

Allowing environment access lets any workflow on that n8n instance read the variables. On a shared instance, store the keys as n8n **Header Auth** credentials and select them in the two HTTP Request nodes instead.

This setup has not been tested with real keys.

## Publish to WordPress (optional)

1. Enable the **Publish to WordPress (real)** node.
2. Add a WordPress credential (site URL, username, application password).

Real articles are published straight away. The sample article is created as a draft. Keep the mock node enabled, because **Run Log** follows it.
