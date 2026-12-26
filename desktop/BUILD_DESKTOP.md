# SuperAI FilmNarrator Studio · desktop builds

Build from the repository root on the target OS using Node 22.12+:

```sh
npm ci
npm run build
python desktop/pywebview_launcher.py --no-webview --host 127.0.0.1 --port 0 --dist-dir dist
```

Open the printed URL, then stop with Ctrl+C. The same stdlib HTTP server runs inside the desktop wrapper. It serves only the built UI, never the project root. Port 0 lets the OS allocate the port atomically. Use a fixed free port for a stable local-storage origin. Allowed hosts: `127.0.0.1`, `localhost` (IPv4), `::1`. Missing `dist/index.html` or a busy explicit port is an error.

## Python window and packaging

Use a fresh Python 3.11+ virtual environment, Windows with WebView2 Runtime or macOS with WebKit. On Linux install a pywebview GUI backend or use `--no-webview`. If pywebview is absent the launcher stays in HTTP-only mode. Closing the window stops the server.

```sh
python -m pip install pywebview pyinstaller
python desktop/pywebview_launcher.py
python -m unittest discover -s desktop -v
python -m PyInstaller --noconfirm --windowed --onedir --name FilmNarrator --add-data "dist:dist" --distpath release/python --workpath build/python desktop/pywebview_launcher.py
```

Use PyInstaller 6+ (`source:dest` notation). Distribute the full `release/python/FilmNarrator/` directory including its `.exe` on Windows, or `release/python/FilmNarrator.app` on macOS. Do not use the default PyInstaller output directory: `dist/` is the Vite input for packaging.

## Electron alternative: Windows installer and macOS disk image

In a clean staging copy with `dist/` already built, install Electron and electron-builder as **development** dependencies; keep them out of the web runtime. Use an approved, pinned toolchain for releases. No global executable links are needed.

```sh
npm install --save-dev electron electron-builder
# Windows runner → NSIS .exe
node node_modules/electron-builder/cli.js --config desktop/electron-config.json --win nsis
# macOS runner → .dmg
node node_modules/electron-builder/cli.js --config desktop/electron-config.json --mac dmg
```

Artifacts go to `release/electron/`. The sandboxed renderer uses an ephemeral loopback server; no Node access, preload API or remote navigation is required. Test each native build on its target OS: open Demo, change language, save/import a preset, submit a batch and quit. Confirm the listener closes.

## Release boundary

These are packaging instructions, not signed releases. Use platform signing and notarization only in a separately authorized release process. Never package credentials, environment files, user presets, uploaded media or local configuration. Keep all credential inputs empty. Neither shell launches the Node bridge or an upstream service. Demo runs offline; for Live follow `bridge/README.md` and start the bridge separately on loopback port 8787. Do not relax CORS.

Powered by [NarratoAI](https://github.com/linyqh/NarratoAI), MIT License — Copyright (c) 2024 linyq. UI Workbench & Bridge Layer © SuperAI Studio.
