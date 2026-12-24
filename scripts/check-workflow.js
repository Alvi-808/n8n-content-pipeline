#!/usr/bin/env node
// Static checks for workflow.json. No dependencies.
// Usage: node scripts/check-workflow.js [path/to/workflow.json]
'use strict';

const fs = require('fs');
const path = require('path');

const file = process.argv[2] || path.join(__dirname, '..', 'workflow.json');

const PRIMARY = 'Generate Article - Primary (Groq)';
const GATE = 'IF Primary Failed?';
const FALLBACK = 'Fallback - Gemini';
const JOIN = 'Normalize LLM Output';

// Shapes of real secrets that must never appear anywhere in the file.
const SECRET_PATTERNS = [
  ['Groq API key', /gsk_[A-Za-z0-9]{20,}/],
  ['Google API key', /AIza[A-Za-z0-9_-]{30,}/],
  ['sk- style API key', /\bsk-[A-Za-z0-9_-]{20,}/],
  ['literal bearer token', /Bearer\s+[A-Za-z0-9._-]{16,}/],
  ['NVIDIA API key', /nvapi-[A-Za-z0-9_-]{20,}/],
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['password in a URL', /:\/\/[^/\s"']+:[^/\s"'@]+@/],
];
const SECRET_NAMES = /^(authorization|x-goog-api-key|x-api-key|api[-_]?key|password|token|secret|access[-_]?token)$/i;

function check(text) {
  let workflow;
  try {
    workflow = JSON.parse(text);
  } catch (err) {
    return ['not valid JSON: ' + err.message];
  }
  const errors = [];
  const nodes = workflow && workflow.nodes;
  const connections = workflow && workflow.connections;
  if (!Array.isArray(nodes) || !connections) {
    return ['missing "nodes" array or "connections" object'];
  }

  const byName = new Map();
  for (const node of nodes) {
    if (byName.has(node.name)) errors.push('duplicate node name: ' + node.name);
    byName.set(node.name, node);
  }

  // every connection starts and ends on an existing node
  for (const [source, outputs] of Object.entries(connections)) {
    if (!byName.has(source)) errors.push('connection from missing node: ' + source);
    for (const branches of Object.values(outputs)) {
      for (const branch of branches) {
        for (const link of branch || []) {
          if (!byName.has(link.node)) {
            errors.push('connection to missing node: ' + source + ' to ' + link.node);
          }
        }
      }
    }
  }

  // no stored credentials, no keys
  for (const [label, pattern] of SECRET_PATTERNS) {
    if (pattern.test(text)) errors.push('possible secret in file: ' + label);
  }
  const walk = (value, where) => {
    if (!value || typeof value !== 'object') return;
    if (value.credentials) errors.push('credentials block in: ' + where);
    // header lists are stored as {name, value} pairs
    const pairs = Object.entries(value);
    if (typeof value.name === 'string') pairs.push([value.name, value.value]);
    for (const [key, v] of pairs) {
      // allowed only as an n8n expression that reads the environment
      if (SECRET_NAMES.test(key) && typeof v === 'string' && v !== '' &&
          !/^=(Bearer )?\{\{\s*\$env\.[A-Z0-9_]+\s*\}\}$/.test(v)) {
        errors.push('literal value for "' + key + '" in: ' + where);
      }
    }
    for (const child of Object.values(value)) walk(child, where);
  };
  for (const node of nodes) walk(node, node.name);

  // failover path
  const targets = (name, output) =>
    ((((connections[name] || {}).main || [])[output]) || []).map((link) => link.node);
  const need = (from, output, to) => {
    if (!targets(from, output).includes(to)) {
      errors.push('path broken: "' + from + '" output ' + output +
                  ' must connect to "' + to + '"');
    }
  };
  for (const name of [PRIMARY, GATE, FALLBACK, JOIN]) {
    if (!byName.has(name)) errors.push('failover node missing: ' + name);
    else if (byName.get(name).disabled) errors.push('failover node disabled: ' + name);
  }
  need(PRIMARY, 0, GATE);
  need(GATE, 0, FALLBACK); // true: the primary failed
  need(GATE, 1, JOIN);     // false: the primary answered
  need(FALLBACK, 0, JOIN);
  need('Schedule Trigger', 0, 'Keyword Queue');
  need('Keyword Queue', 0, PRIMARY);
  need(JOIN, 0, 'SEO Package');
  need('SEO Package', 0, 'Publish to WordPress (mock)');
  need('Publish to WordPress (mock)', 0, 'Run Log');
  for (const name of [PRIMARY, FALLBACK]) {
    const node = byName.get(name);
    if (node && node.onError !== 'continueRegularOutput') {
      errors.push('"' + name + '" must continue on error, or one failure stops the run');
    }
  }

  // nothing goes live by itself
  if (workflow.active) errors.push('the workflow must not be active');
  for (const node of nodes.filter((n) => n.type === 'n8n-nodes-base.wordpress')) {
    if (!node.disabled) errors.push('"' + node.name + '" must be disabled');
    if (((node.parameters || {}).additionalFields || {}).status !== 'draft') errors.push('"' + node.name + '" must create drafts');
  }

  // the scripts inside the Code nodes can be read by JavaScript
  for (const node of nodes.filter((n) => n.type === 'n8n-nodes-base.code')) {
    try {
      new Function('return async () => {' + node.parameters.jsCode + '\n}');
    } catch (err) {
      errors.push('syntax error in "' + node.name + '": ' + err.message);
    }
  }
  return errors;
}

let text;
try {
  text = fs.readFileSync(file, 'utf8');
} catch (err) {
  console.error('FAIL cannot read file: ' + err.message);
  process.exit(1);
}
const errors = check(text);
for (const error of errors) console.error('FAIL ' + error);
if (errors.length) process.exit(1);
console.log('OK ' + path.basename(file) + ': JSON, connections, Code nodes, no known key formats, drafts only');
