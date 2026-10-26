# Homebot Library

A private, read-only file library for browsing Markdown, code, configuration, text, and image files from a local folder. It pairs a small Next.js app with Caddy for HTTPS and runs as a Docker Compose stack.

## Features

- Browse folders on demand and search names across the mounted library.
- Read Markdown with tables, task lists, local images, links, syntax-highlighted code blocks, and Mermaid diagrams.
- Read common source and configuration files with syntax highlighting; preview images, PDFs, HTML, CSV/TSV, audio, and video in their native viewers.
- Browse other file types and download them even when the browser cannot render them natively.
- Copy or download files, switch between light and dark themes, and revisit recently opened files.
- Sign in with a shared passphrase before the file APIs are available.
- The source folder is mounted read-only. The app has no file write or delete operations.
- Paths are checked against the library root, and links through symlinks outside that root are rejected.

## Requirements

- Docker Engine and Docker Compose v2
- A host directory to browse (the default is `/home/w1`)
- A local DNS or hosts-file entry for `homebot.local` pointing to the Docker host

The Compose stack listens on port `18443` for HTTPS. Caddy creates a private local CA certificate, so clients must trust its root certificate to avoid browser certificate warnings. The first build downloads Node packages from npm.

## Start

Clone the repository and enter it:

```sh
git clone https://github.com/WIRIN-prod/homebot-library.git
cd homebot-library
```

Create local credentials, then start the stack:

```sh
cp .env.example .env
DOCS_PASSWORD="$(openssl rand -hex 24)"
AUTH_SECRET="$(openssl rand -hex 32)"
printf 'DOCS_PASSWORD=%s\nAUTH_SECRET=%s\n' "$DOCS_PASSWORD" "$AUTH_SECRET" > .env
chmod 600 .env
docker compose up -d --build --remove-orphans
```

Open **https://homebot.local:18443** and sign in with the `DOCS_PASSWORD` value from `.env`.

Useful commands:

```sh
docker compose logs -f reader  # follow app logs
docker compose restart reader # restart the app
docker compose down            # stop the stack; named Caddy data is retained
```

To serve a different folder, change the bind mount in `docker-compose.yml`:

```yaml
volumes:
  - /path/to/your/files:/docs:ro
```

## HTTPS setup

Point `homebot.local` to the server's LAN IP in router DNS, or add an equivalent hosts-file entry on each client. To export Caddy's local CA certificate:

```sh
docker compose exec caddy cat /data/caddy/pki/authorities/local/root.crt > homebot-root.crt
```

Install `homebot-root.crt` in the trusted root certificate store on each browser device. Keep the private CA key in Caddy's data volume private; only distribute the root certificate.

## Supported previews

Markdown (`.md`, `.mdx`, `.rst`, and related formats), Mermaid diagrams, common programming and configuration languages, diffs, images, PDFs, HTML, CSV/TSV, audio, and video. Text previews are limited to 2 MB and inline image previews to 12 MB. Other files remain visible with size information and a download action. Generated and dependency folders such as `.git`, `node_modules`, `dist`, and `build` are skipped. Hidden files can be shown from the interface.

## Security notes

The reader is intended for a trusted home network. Anyone who knows the shared passphrase can read and download supported files under the mounted directory. The browser session is signed and stored in an HTTP-only, secure cookie that expires after 14 days. Use a unique passphrase and do not expose the port to the public internet without a stronger access-control layer.

`.env`, runtime data, dependencies, and build output are excluded from Git. Do not commit secrets or private files.

## Development

Requires Node.js 20.9 or newer.

```sh
npm install
npm run dev
```

The development server uses `/docs` as its library root; create a local `docs` directory or set `DOCS_ROOT` to a directory you own. Set `DOCS_PASSWORD` and `AUTH_SECRET` in the environment before opening the app.

## License

No license has been granted. Public visibility of this repository does not grant permission to copy, modify, or redistribute its code.
