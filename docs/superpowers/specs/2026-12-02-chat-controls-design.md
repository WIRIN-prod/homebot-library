# Chat controls: design

Date: 2026-12-02. Phases 1 and 2 approved by the user; phase 3 (claude.ai connectors, plugin marketplace, browser/computer control) is not wanted.

## Intent
A Homebot chat offers the controls of a Claude Code desktop session, for Claude and, where Codex supports it, Codex.

## Phase 1
Model and effort at any time; permissions Ask / Edits / Plan / Auto (Claude); images and files; `/` commands and `@` files;
Restart (reloads skills, plugins, MCP servers, settings); MCP status, reconnect, on/off; context usage and compact;
messages typed while it replies are queued.

## Phase 2
Fork; edit and resend from an earlier message; restore files to before a message (Claude); changes (git diff) and per-edit diffs;
side chat; thinking; background tasks with Stop (Claude).

## Decisions
- A change of model, effort or permissions applies from the next message: the agent process is reopened on the same conversation. One mechanism for both agents.
- Edit-and-resend and rewind never rewrite a conversation: they fork it, and the original stays in History.
- Uploads go to `~/homebot-uploads` (agent service, mode 0600, 20 MB each). The file viewer stays read-only. (Builder's default; the user did not answer.)
- No "bypass permissions". (Builder's default.)
- Restoring files asks first and shows what will change. The SDK only tracks its own Write/Edit changes, not what a shell command did.
- shadcn components only.
