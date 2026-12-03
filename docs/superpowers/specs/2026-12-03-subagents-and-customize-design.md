# Subagents, session panel, and Customize (MCP, skills, plugins)

Approved 2026-12-03 ("start with subagent", "go ahead for MCP and skills/plugins"). Layout follows Claude Code Desktop.

## Intent
- A person sees what each subagent is doing, in the chat and in a side panel, live and after reload.
- MCP servers and plugins are managed from the app or from the `claude`/`codex` commands, and open chats pick up changes by themselves.

## Subagents
- The SDK is asked to forward subagent messages (`forwardSubagentText`). Their items carry `parent` = the id of the call that started them.
- The call is a card: type, task, status, tool count, time, current activity, its steps and answer, Stop while running.
- History is read from `listSubagents` / `getSubagentMessages`.
- A command that runs in the foreground no longer adds its own "Task" line.

## Session panel
Right of the chat (a sheet on a phone), closed until opened, remembered: Tasks (subagents, background commands), Plan, Changes, Context.

## Customize (sidebar)
- MCP servers: list both agents, add (command or URL, variables/headers; Claude for all projects or one folder), remove, check connections.
- Skills: list, and "Reload" for open chats.
- Plugins (Claude): installed with enable/disable/update/remove, search and install, add or remove marketplaces.
- Everything goes through the `claude` and `codex` commands. Secrets are never sent back to the browser: only the names of variables and headers, and only the origin of a URL.

## Picking up changes
Each chat remembers a fingerprint of the MCP and plugin settings it started with. Before the next message, a different fingerprint restarts the agent on the same conversation, unless a background task is still running.

## Approaches considered
Restart at next message (chosen); restart as soon as settings change (more machinery); `setMcpServers` on a running chat (would copy Claude's settings rules).

## Not included
Browser (OAuth) sign-in to servers, claude.ai connectors, Codex plugins and Codex subagents.
