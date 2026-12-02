# Homebot chat: design

Date: 2026-12-02. Status: approved. Replaces the terminal-first phases of 2026-12-02-webos-design.md.

## Intent
Talk to Claude Code and Codex in Homebot as chats, beside your files. No terminal window needed, one app.

## Decisions
- Claude runs through the Claude Agent SDK; Codex through `codex app-server`. Both use the host's existing sign-ins.
- A small agent service (`agents/`, this repo) runs on the host, so rebuilding the web app does not stop a reply.
- Homebot's Caddy sends `/agents/*` to it only for signed-in, same-origin requests, and adds a key the browser never sees.
- Sessions are grouped in projects (folders). A session stays open, and its agent running, until closed. Past conversations come from each provider and live under History; Homebot stores no conversation, only projects and open sessions.
- Each project is the file viewer. New projects come from the folder you are in or a folder browser. The library can be the whole server, read-only (`DOCS_DIR=/`).
- A small "Run command" terminal stays. The other terminal screens and tmuxlab go once chat does the job, on the user's word.

## Tested before design (2026-12-02)
Both: streaming text, an approval that waits for a person, stop, history, resume, existing sign-in.
Claude also: a multiple-choice question answered by code; user skills and hooks load.

## Safety
- Permission modes offered: Ask before acting (default), Accept edits, Read only / plan. No "skip every check".
- Agent text is untrusted: no raw HTML, and images are shown as links (an image URL could leak data).
- The service listens on 127.0.0.1 only and refuses requests without its key.

## Limits
- Restarting the service stops replies in progress; conversations can be resumed.
- A conversation open in a terminal should be closed there before continuing it in chat.
- Terminal-only commands and menus are not carried over.
- Claude plan billing for SDK use follows Anthropic's help article of 2026-10-30 and could change.
- Others running this public repo should use their own API key for Claude.
