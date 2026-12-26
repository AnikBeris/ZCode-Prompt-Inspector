import { createInterface } from 'node:readline';
import { appendFile, mkdir, readFile, rename, stat } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

const MAX_LOG_BYTES = 8 * 1024 * 1024;
const MAX_PROMPT_CHARS = 50_000;
const MAX_FIELD_CHARS = 8_000;
const dataDir = process.env.ZCODE_PLUGIN_DATA || path.join(os.homedir(), '.zcode', 'prompt-inspector');
const settingsPath = path.join(dataDir, 'settings.json');
const logPath = path.join(dataDir, 'events.jsonl');

function redactString(value, limit = MAX_FIELD_CHARS) {
  let text = String(value ?? '');
  text = text
    .replace(/(authorization\s*[:=]\s*bearer\s+)[^\s"'`,;]+/gi, '$1[REDACTED]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+\/-]+=*/gi, 'Bearer [REDACTED]')
    .replace(/((?:api[_-]?key|access[_-]?token|refresh[_-]?token|password|passwd|secret)\s*[:=]\s*["']?)[^\s"'`,;]+/gi, '$1[REDACTED]')
    .replace(/\b(sk-[A-Za-z0-9_-]{12,}|tvly-[A-Za-z0-9_-]{12,})\b/g, '[REDACTED_TOKEN]');
  return text.length > limit ? `${text.slice(0, limit)}\n… [truncated]` : text;
}

function clean(value, depth = 0) {
  if (depth > 5) return '[max depth]';
  if (typeof value === 'string') return redactString(value);
  if (Array.isArray(value)) return value.slice(0, 40).map((item) => clean(item, depth + 1));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, item] of Object.entries(value).slice(0, 80)) {
      if (/^(api[_-]?key|password|passwd|secret|authorization|access[_-]?token|refresh[_-]?token)$/i.test(key)) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = clean(item, depth + 1);
      }
    }
    return out;
  }
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) return value;
  return undefined;
}

async function readSettings() {
  try {
    return JSON.parse(await readFile(settingsPath, 'utf8'));
  } catch {
    return { captureEnabled: true };
  }
}

async function readStdin() {
  let raw = '';
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of rl) raw += `${line}\n`;
  return raw.trim();
}

try {
  const raw = await readStdin();
  if (!raw) process.exit(0);
  const input = JSON.parse(raw);
  const settings = await readSettings();
  if (settings.captureEnabled === false) process.exit(0);

  await mkdir(dataDir, { recursive: true });
  try {
    const info = await stat(logPath);
    if (info.size >= MAX_LOG_BYTES) {
      const previous = `${logPath}.1`;
      try { await unlink(previous); } catch {}
      try { await rename(logPath, previous); } catch {}
    }
  } catch {}

  const eventName = input.hook_event_name || input.hookEventName || 'Unknown';
  const prompt = eventName === 'UserPromptSubmit' ? redactString(input.prompt || '', MAX_PROMPT_CHARS) : undefined;
  const record = {
    timestamp: new Date().toISOString(),
    event: eventName,
    sessionId: input.session_id || input.sessionId || process.env.ZCODE_SESSION_ID || null,
    cwd: input.cwd || process.env.ZCODE_PROJECT_DIR || process.env.ZCODE_WORKSPACE_ROOT || process.cwd(),
    permissionMode: input.permission_mode || input.permissionMode || null,
    agentType: input.agent_type || input.agentType || null,
    model: input.model || null,
    source: input.source || null,
    prompt,
    toolName: input.tool_name || input.toolName || null,
    toolUseId: input.tool_use_id || input.toolUseId || null,
    toolInput: input.tool_input ? clean(input.tool_input) : undefined,
    toolResponse: input.tool_response ? clean(input.tool_response) : undefined,
    error: input.error ? clean(input.error) : undefined,
    errorDetails: input.error_details ? clean(input.error_details) : undefined,
    lastAssistantMessage: input.last_assistant_message
      ? redactString(input.last_assistant_message, MAX_FIELD_CHARS)
      : undefined,
    transcriptPath: input.transcript_path || input.transcriptPath || null
  };

  await appendFile(logPath, `${JSON.stringify(record)}\n`, 'utf8');
} catch (error) {
  // Capture is diagnostic only: a logging failure must never block ZCode.
  process.stderr.write(`[prompt-inspector] capture warning: ${error?.message || error}\n`);
  process.exitCode = 0;
}
