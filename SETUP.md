# Setup

You need [Node.js](https://nodejs.org) 24. I tested this with n8n 2.50.19 in December 2026. No API keys are needed for the demo.

## Run the demo

1. Start n8n. The first run downloads it, which is large and takes a while.

   ```
   npx n8n
   ```

2. Open http://localhost:5678 and create the local owner account if asked.
3. Create a new workflow, open the menu at the top right, choose **From file** and pick `workflow.json`.
4. Click **Execute workflow**, then open the **Run Log** node.

The mock publish target is `httpbin.org`, so that step needs internet access. If it cannot be reached, the run log says `mock_publish_failed`.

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

Allowing environment access lets any workflow on that n8n instance read the variables. On a shared instance, store the keys as n8n **Header Auth** credentials and select them in the two HTTP Request nodes instead. Then delete the header that reads `$env` in both nodes, or n8n stops there before it sends anything.

This setup has not been tested with real keys.

## Publish to WordPress (optional)

1. Enable the **Publish to WordPress (real)** node.
2. Add a WordPress credential (site URL, username, application password).

Every article, the sample too, is created as a draft. Every run picks the same keyword, so if you activate the schedule you get a new draft on the same topic every 6 hours. Keep the mock node enabled, because **Run Log** follows it.
