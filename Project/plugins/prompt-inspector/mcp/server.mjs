import { createInterface } from 'node:readline';
import { readFile, writeFile, mkdir, readdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

const SERVER = { name: 'prompt-inspector', version: '0.1.0' };
const PANEL_URI = 'ui://prompt-inspector/panel.html';
const SNAPSHOT_URI = 'prompt-inspector://snapshot';
const WORKSPACE = path.resolve(process.env.ZCODE_WORKSPACE_ROOT || process.cwd());
const DATA_DIR = process.env.ZCODE_PLUGIN_DATA || path.join(os.homedir(), '.zcode', 'prompt-inspector');
const SETTINGS = path.join(DATA_DIR, 'settings.json');
const EVENTS = path.join(DATA_DIR, 'events.jsonl');
const PREVIOUS_EVENTS = `${EVENTS}.1`;

const TOOL_DEFS = [
  {
    name: 'prompt_inspector_open',
    description: 'Open the Prompt Inspector side panel showing locally captured prompts, skills, hooks, timeline, and agent activity.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    _meta: { ui: { resourceUri: PANEL_URI, surface: 'inspector', visibility: ['model', 'app'] } }
  },
  {
    name: 'prompt_inspector_get_snapshot',
    description: 'Read the current Prompt Inspector snapshot. Intended for the Prompt Inspector UI.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    _meta: { ui: { visibility: ['app'] } }
  },
  {
    name: 'prompt_inspector_set_capture',
    description: 'Pause or resume local Prompt Inspector event capture.',
    inputSchema: {
      type: 'object',
      properties: { enabled: { type: 'boolean', description: 'true enables capture; false pauses capture.' } },
      required: ['enabled'],
      additionalProperties: false
    },
    _meta: { ui: { visibility: ['app'] } }
  },
  {
    name: 'prompt_inspector_clear_history',
    description: 'Clear the locally stored Prompt Inspector event history.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    _meta: { ui: { visibility: ['app'] } }
  }
];

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}
function ok(id, result) {
  send({ jsonrpc: '2.0', id, result });
}
function fail(id, code, message) {
  send({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
}
function textResult(data, text = 'OK') {
  return { content: [{ type: 'text', text }], structuredContent: data, isError: false };
}

async function ensureDataDir() {
  await mkdir(DATA_DIR, { recursive: true });
}
async function readSettings() {
  try {
    return { captureEnabled: true, ...JSON.parse(await readFile(SETTINGS, 'utf8')) };
  } catch {
    return { captureEnabled: true };
  }
}
async function writeSettings(settings) {
  await ensureDataDir();
  await writeFile(SETTINGS, `${JSON.stringify(settings, null, 2)}\n`, 'utf8');
}
async function readEventFile(file) {
  try {
    const raw = await readFile(file, 'utf8');
    return raw.split(/\r?\n/).filter(Boolean).map((line) => {
      try { return JSON.parse(line); } catch { return null; }
    }).filter(Boolean);
  } catch {
    return [];
  }
}
async function getEvents() {
  const [previous, current] = await Promise.all([readEventFile(PREVIOUS_EVENTS), readEventFile(EVENTS)]);
  return [...previous, ...current].slice(-1500);
}

async function walkSkillDirs(baseDir, scope, found, depth = 0) {
  if (depth > 5) return;
  let entries;
  try { entries = await readdir(baseDir, { withFileTypes: true }); } catch { return; }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(baseDir, entry.name);
    const skillFile = path.join(dir, 'SKILL.md');
    try {
      const content = await readFile(skillFile, 'utf8');
      const desc = content.match(/^description:\s*(.+)$/mi)?.[1]?.trim()
        || content.split(/\r?\n/).find((line) => line.trim() && !line.startsWith('#'))?.trim()
        || 'Skill file found';
      found.push({ name: entry.name, description: desc.slice(0, 240), scope, path: skillFile });
    } catch {}
  }
}
async function findSkills(events) {
  const found = [];
  const home = os.homedir();
  const dirs = [
    [path.join(WORKSPACE, '.zcode', 'skills'), 'Workspace'],
    [path.join(home, '.zcode', 'skills'), 'User'],
    [path.join(WORKSPACE, '.claude', 'skills'), 'Workspace · Claude'],
    [path.join(home, '.claude', 'skills'), 'User · Claude'],
    [path.join(WORKSPACE, '.agents', 'skills'), 'Workspace · Agents'],
    [path.join(home, '.agents', 'skills'), 'User · Agents']
  ];
  for (const [dir, scope] of dirs) await walkSkillDirs(dir, scope, found);

  const observedText = events.map((event) => JSON.stringify({
    toolName: event.toolName,
    toolInput: event.toolInput,
    prompt: event.prompt
  })).join('\n').toLowerCase();

  const unique = new Map();
  for (const skill of found) {
    const p = skill.path.toLowerCase().replaceAll('\\', '/');
    const name = skill.name.toLowerCase();
    const observed = observedText.includes(p) ||
      new RegExp(`[/\\\\]${name}[/\\\\]skill\\.md`, 'i').test(observedText) ||
      observedText.includes(`$${name}`);
    const previous = unique.get(`${skill.scope}:${skill.name}`);
    if (!previous) unique.set(`${skill.scope}:${skill.name}`, { ...skill, status: observed ? 'Observed' : 'Available' });
    else if (observed) previous.status = 'Observed';
  }
  return [...unique.values()].sort((a, b) => a.name.localeCompare(b.name));
}

async function findMarkdownFiles(dir, prefix, output, maxDepth = 3, depth = 0) {
  if (depth > maxDepth || output.length >= 40) return;
  let entries;
  try { entries = await readdir(dir, { withFileTypes: true }); } catch { return; }
  for (const entry of entries) {
    if (output.length >= 40) break;
    const full = path.join(dir, entry.name);
    if (entry.isFile() && /\.(md|mdc|txt)$/i.test(entry.name)) {
      try {
        const body = await readFile(full, 'utf8');
        output.push({
          name: entry.name,
          path: path.relative(WORKSPACE, full),
          chars: body.length,
          preview: body.slice(0, 1200),
          source: prefix
        });
      } catch {}
    } else if (entry.isDirectory() && !['node_modules', '.git', 'Build', 'dist'].includes(entry.name)) {
      await findMarkdownFiles(full, prefix, output, maxDepth, depth + 1);
    }
  }
}
async function findProjectContext() {
  const output = [];
  const rootFiles = ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md', 'CODEX.md'];
  for (const name of rootFiles) {
    const full = path.join(WORKSPACE, name);
    try {
      const body = await readFile(full, 'utf8');
      output.push({ name, path: name, chars: body.length, preview: body.slice(0, 1200), source: 'Workspace root' });
    } catch {}
  }
  await findMarkdownFiles(path.join(WORKSPACE, '.zcode', 'rules'), '.zcode/rules', output);
  await findMarkdownFiles(path.join(WORKSPACE, '.claude', 'rules'), '.claude/rules', output);
  await findMarkdownFiles(path.join(WORKSPACE, '.agents', 'rules'), '.agents/rules', output);
  return output;
}

async function getSnapshot() {
  const [settings, events, contextFiles] = await Promise.all([
    readSettings(), getEvents(), findProjectContext()
  ]);
  const actualSkills = await findSkills(events);
  const latestPrompt = [...events].reverse().find((event) => event.event === 'UserPromptSubmit' && event.prompt);
  const latestSession = [...events].reverse().find((event) => event.event === 'SessionStart');
  const latestAgentEvent = [...events].reverse().find((event) => event.agentType);
  const eventCounts = {};
  for (const event of events) eventCounts[event.event] = (eventCounts[event.event] || 0) + 1;
  const toolEvents = events.filter((event) => event.toolName);
  const agentCalls = toolEvents.filter((event) => /^(Agent|Task)$/i.test(event.toolName));
  return {
    captureEnabled: settings.captureEnabled !== false,
    workspace: WORKSPACE,
    pluginData: DATA_DIR,
    eventCount: events.length,
    lastEventAt: events.at(-1)?.timestamp || null,
    latestPrompt: latestPrompt ? {
      timestamp: latestPrompt.timestamp,
      text: latestPrompt.prompt,
      sessionId: latestPrompt.sessionId
    } : null,
    contextFiles,
    skills: actualSkills,
    hookCounts: eventCounts,
    hookEvents: ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PermissionRequest', 'PostToolUse', 'PostToolUseFailure', 'Stop'],
    agentActivity: {
      model: latestSession?.model || null,
      agentType: latestAgentEvent?.agentType || latestSession?.agentType || null,
      latestTool: toolEvents.at(-1)?.toolName || null,
      agentCalls: agentCalls.slice(-30).map((event) => ({ timestamp: event.timestamp, toolInput: event.toolInput }))
    },
    timeline: events.slice(-250).reverse(),
    limitations: [
      'ZCode Hooks expose the submitted user prompt and lifecycle event payloads, not the complete serialized system prompt sent to the model.',
      'Project context files are discovered locally; their presence does not prove that ZCode injected their full contents into this request.',
      'A skill is marked Observed only when its path or explicit skill reference appears in captured events. The host does not expose a definitive active-skill list.'
    ]
  };
}

const PANEL_HTML = await readFile(new URL('./panel.html', import.meta.url), 'utf8');

async function handleTool(name, args = {}) {
  switch (name) {
    case 'prompt_inspector_open':
      return textResult({ opened: true, workspace: WORKSPACE }, 'Prompt Inspector panel requested.');
    case 'prompt_inspector_get_snapshot':
      return textResult(await getSnapshot(), 'Prompt Inspector snapshot.');
    case 'prompt_inspector_set_capture': {
      if (typeof args.enabled !== 'boolean') throw new Error('enabled must be a boolean');
      const settings = await readSettings();
      settings.captureEnabled = args.enabled;
      await writeSettings(settings);
      return textResult({ captureEnabled: args.enabled }, args.enabled ? 'Capture resumed.' : 'Capture paused.');
    }
    case 'prompt_inspector_clear_history': {
      await ensureDataDir();
      for (const file of [EVENTS, PREVIOUS_EVENTS]) {
        try { await unlink(file); } catch {}
      }
      return textResult({ cleared: true }, 'Prompt Inspector history cleared.');
    }
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

async function handleRequest(message) {
  const { id, method, params = {} } = message;
  if (id === undefined || id === null) return;
  try {
    switch (method) {
      case 'initialize':
        ok(id, {
          protocolVersion: params.protocolVersion || '2024-11-05',
          capabilities: { tools: { listChanged: false }, resources: { subscribe: false, listChanged: false } },
          serverInfo: SERVER,
          instructions: 'Prompt Inspector captures local ZCode hook events. It does not expose the full serialized model prompt.'
        });
        return;
      case 'ping':
        ok(id, {});
        return;
      case 'tools/list':
        ok(id, { tools: TOOL_DEFS });
        return;
      case 'tools/call': {
        const result = await handleTool(params.name, params.arguments || {});
        ok(id, result);
        return;
      }
      case 'resources/list':
        ok(id, { resources: [
          { uri: PANEL_URI, name: 'Prompt Inspector panel', mimeType: 'text/html;profile=mcp-app', description: 'Interactive Prompt Inspector side panel.' },
          { uri: SNAPSHOT_URI, name: 'Prompt Inspector snapshot', mimeType: 'application/json', description: 'Captured local prompt and hook event snapshot.' }
        ] });
        return;
      case 'resources/read': {
        if (params.uri === PANEL_URI) {
          ok(id, { contents: [{ uri: PANEL_URI, mimeType: 'text/html;profile=mcp-app', text: PANEL_HTML }] });
          return;
        }
        if (params.uri === SNAPSHOT_URI) {
          ok(id, { contents: [{ uri: SNAPSHOT_URI, mimeType: 'application/json', text: JSON.stringify(await getSnapshot()) }] });
          return;
        }
        fail(id, -32602, `Unknown resource URI: ${params.uri}`);
        return;
      }
      default:
        fail(id, -32601, `Method not found: ${method}`);
    }
  } catch (error) {
    fail(id, -32000, error?.message || String(error));
  }
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const message = JSON.parse(trimmed);
    if (Array.isArray(message)) {
      for (const item of message) void handleRequest(item);
    } else {
      void handleRequest(message);
    }
  } catch (error) {
    process.stderr.write(`[prompt-inspector] invalid JSON-RPC input: ${error?.message || error}\n`);
  }
});
process.stderr.write('[prompt-inspector] stdio MCP server ready\n');
