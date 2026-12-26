# Prompt Inspector 0.1.0

Local-first ZCode UI Plugin for inspecting captured hook events.

## Requirements

- ZCode Desktop with UI Plugin / MCP Apps side-panel support.
- Node.js available as `node` in the ZCode process PATH.
- No Python, npm install, or third-party Node package is required by this plugin.
- Interactive plugin pages are documented for local Desktop workspaces. Remote, web, and mobile workspaces do not currently support these UI panels.

## Install from a local marketplace

1. Extract the complete `prompt-inspector-marketplace` directory to a stable location, for example `D:\_ZCode_Project\PromptInspector`.
2. In ZCode Desktop, open **Plugin Marketplace → Add** (or **Manage Plugins → Add your own marketplace**).
3. Select the extracted directory that contains `marketplace.json`.
4. Install and enable **Prompt Inspector**.
5. Start a new local workspace session, or run `/reload` in an existing task.
6. Run `/prompt-inspector` or ask the Agent to open Prompt Inspector. The `prompt_inspector_open` tool should open the session side panel.
7. Send a new message in the main chat. The panel should update with the captured `UserPromptSubmit` and subsequent Hook events.

## What it captures

The plugin records the following ZCode Hook events locally:

- `SessionStart`
- `UserPromptSubmit`
- `PreToolUse`
- `PermissionRequest`
- `PostToolUse`
- `PostToolUseFailure`
- `Stop`

The capture hook is passive: it writes no Hook output and does not alter model prompts, tool inputs, permissions, or tool results. The UI can pause/resume capture and clear the local event history.

## Data location

Events and settings are stored under the ZCode-provided `ZCODE_PLUGIN_DATA` directory. When the host does not provide it, the capture script falls back to `~/.zcode/prompt-inspector`. The hook rotates the event file after 8 MiB and retains one previous file.

## Important visibility limits

ZCode Hook input exposes the submitted `prompt`, tool event payloads, and some session/agent metadata. It does **not** expose the complete serialized system prompt or an exact token-by-token model context dump. The panel therefore distinguishes captured fields from locally discovered project files and skills. A discovered `AGENTS.md` or skill file is not proof that its contents were injected into a particular model request.

Skill status is heuristic:

- **Available**: a local `SKILL.md` was found in a supported skill directory.
- **Observed**: a skill file path or explicit `$skill-name` reference appeared in captured hook data.

The ZCode host does not currently provide a definitive active-skill list through Hooks.

## Troubleshooting

- If MCP loads but the side panel does not, check whether this ZCode Desktop build supports UI Plugin surfaces / MCP Apps.
- If hooks do not appear, ensure the plugin is enabled and start a new session. Plugin hooks are loaded at session start.
- If the server does not start, verify `node --version` in the same Windows account/session that launches ZCode.
- Logs are intentionally written only to stderr; stdout is reserved for MCP JSON-RPC messages.
