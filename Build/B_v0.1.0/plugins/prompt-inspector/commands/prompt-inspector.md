---
description: Open the Prompt Inspector side panel and inspect captured prompts, Skills, Hooks, and agent activity.
---

Open the Prompt Inspector UI by calling the `prompt_inspector_open` MCP tool from the Prompt Inspector plugin. If the tool is not available, report that the plugin is not enabled or that this ZCode build does not support UI Plugin surfaces. Do not claim to show the full serialized system prompt: the plugin only displays fields exposed through ZCode Hooks.
