#!/usr/bin/env node
// Runs workflow.json in a real n8n, with a local server standing in for Groq, Gemini and httpbin.
// Usage: node scripts/run-in-n8n.js   (needs the "n8n" command)
//
// Only two things change in the copy that runs: the three outside addresses point to the
// local server, and the schedule becomes a manual trigger, because "n8n execute" needs one.
'use strict';

const assert = require('assert');
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const article = (from) => JSON.stringify({
  title: 'Written by ' + from,
  article: '<h2>One</h2><p>Four words are here.</p>',
  meta_description: 'A short description.',
});
const groq = (content) => [200, { choices: [{ message: { content } }] }];
const groqAnswer = groq(article('Groq'));
const geminiAnswer = [200, { candidates: [{ content: { parts: [{ text: article('Gemini') }] } }] }];

const SAMPLE = { provider: /^demo/, title: /Practical 2026 Guide/, words: 121 };
const GEMINI = { gemini: geminiAnswer, provider: /^gemini:/, title: /by Gemini/, words: 5, calls: 'groq gemini publish' };

const SCENARIOS = [
  // n8n blocks $env unless told otherwise, so nothing is sent to a provider at all
  Object.assign({ name: 'fresh n8n without keys: sample article', keys: false, calls: 'publish' }, SAMPLE),
  { name: 'both providers refuse the key: sample article', groq: [401, {}], gemini: [403, {}], provider: /^demo/, title: /Practical 2026 Guide/, words: 121, calls: 'groq gemini publish' },
  { name: 'the primary answers', groq: groqAnswer, gemini: geminiAnswer, provider: /^groq:/, title: /by Groq/, words: 5, calls: 'groq publish' },
  Object.assign({ name: 'the primary is down: Gemini answers', groq: [503, {}] }, GEMINI),
  Object.assign({ name: 'the primary sends broken JSON: Gemini answers', groq: groq('Sure! Here is') }, GEMINI),
  Object.assign({ name: 'the primary sends a blank article: Gemini answers', groq: groq('{"title":"x","article":" "}') }, GEMINI),
  Object.assign({ name: 'both send the wrong shape: sample article', groq: groq('{"article":["x"]}'), gemini: [200, { candidates: [{ content: { parts: [{ text: '{"article":{}}' }] } }] }], calls: 'groq gemini publish' }, SAMPLE),
];

function run(args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn('n8n', args, { env, shell: process.platform === 'win32' });
    let output = '';
    child.stdout.on('data', (d) => { output += d; });
    child.stderr.on('data', (d) => { output += d; });
    const timer = setTimeout(() => child.kill(), 180000);
    child.on('error', reject);
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(output);
      else reject(new Error('n8n ' + args[0] + ' ended with code ' + code + '\n' + output.slice(-3000)));
    });
  });
}

async function main() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'n8n-test-'));
  const env = Object.assign({}, process.env, {
    N8N_USER_FOLDER: home,
    N8N_DIAGNOSTICS_ENABLED: 'false',
  });
  for (const name of ['N8N_BLOCK_ENV_ACCESS_IN_NODE', 'GROQ_API_KEY', 'GEMINI_API_KEY']) delete env[name];
  const envWithKeys = Object.assign({}, env, {
    N8N_BLOCK_ENV_ACCESS_IN_NODE: 'false',
    GROQ_API_KEY: 'groq-test',
    GEMINI_API_KEY: 'gemini-test',
  });

  let scenario;
  let calls;
  const server = http.createServer((req, res) => {
    let text = '';
    req.on('data', (d) => { text += d; });
    req.on('end', () => {
      const name = req.url.slice(1);
      const body = JSON.parse(text); // the workflow must send valid JSON
      calls.push({ name, body, headers: req.headers });
      const [status, answer] = name === 'publish' ? [200, { json: body, url: req.url }] : scenario[name];
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(answer));
    });
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const base = 'http://127.0.0.1:' + server.address().port + '/';

  try {
    const workflow = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'workflow.json'), 'utf8'));
    workflow.id = 'failovertest';
    const node = (name) => workflow.nodes.find((n) => n.name === name);
    Object.assign(node('Schedule Trigger'), { type: 'n8n-nodes-base.manualTrigger', typeVersion: 1, parameters: {} });
    node('Generate Article - Primary (Groq)').parameters.url = base + 'groq';
    node('Fallback - Gemini').parameters.url = base + 'gemini';
    node('Publish to WordPress (mock)').parameters.url = base + 'publish';
    const file = path.join(home, 'workflow.json');
    fs.writeFileSync(file, JSON.stringify(workflow));
    await run(['import:workflow', '--input=' + file], env);

    for (scenario of SCENARIOS) {
      calls = [];
      const output = await run(['execute', '--id=failovertest', '--rawOutput'], scenario.keys === false ? env : envWithKeys);
      assert.strictEqual(calls.map((c) => c.name).join(' '), scenario.calls, scenario.name);
      for (const call of calls) {
        if (call.name === 'groq') assert.strictEqual(call.headers.authorization, 'Bearer groq-test');
        if (call.name === 'gemini') assert.strictEqual(call.headers['x-goog-api-key'], 'gemini-test');
      }
      const published = calls[calls.length - 1].body;
      assert.match(published.meta.provider_used, scenario.provider, scenario.name);
      assert.match(published.title, scenario.title, scenario.name);
      assert.strictEqual(published.meta.word_count, scenario.words, scenario.name);
      assert.match(output, /"status":\s*"mock_published"/, 'the Run Log node did not report "mock_published"');
      console.log('OK ' + scenario.name + ' (' + published.meta.provider_used + ')');
    }
  } finally {
    server.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
}

main().catch((err) => { console.error('FAIL ' + err.message); process.exit(1); });
