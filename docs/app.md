# Desktop App (Tauri)

The desktop app package is `odyseya-pp` and it exposes the orchestrator through Tauri commands.
It uses the Vite frontend package in `web/`.

## Prerequisites
- Rust toolchain (edition 2024)
- Node.js + npm
- `OPENAI_API_KEY` set in the environment

## Dev workflow
From the repo root:

```bash
npm --prefix web install
cargo tauri dev
```

This uses `npm run dev` from the root package manifest and points the app to the dev server
defined in `tauri.conf.json`.

## Build workflow
```bash
npm --prefix web run build
cargo run -p odyseya-pp
```
