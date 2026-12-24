# Kuro

Local-first desktop music player built with a hybrid **Rust native core** (`libmpv` + `rusqlite` + `lofty`) and an **Electron + React + TypeScript** UI, with optional YouTube Music streaming, synced lyrics, and online metadata enrichment.

## Tech Stack

- **Native Core (`native-core`)**: Rust, `napi-rs` (`napi` v2), `rusqlite` (SQLite), `lofty` (tag reading/writing & artwork), `notify` (file watching), `rayon`, `zbus` (Linux MPRIS D-Bus)
- **Audio Engine (`native-core/audio-worker`)**: Standalone Rust worker process wrapping `libmpv` via FFI
- **Desktop Shell (`electron`)**: Electron 43, `esbuild`, `youtubei.js` (InnerTube), `@ghostery/adblocker-electron`
- **Frontend (`src`)**: React 19, TypeScript, Vite 8, Tailwind CSS v4, Zustand 5, `@tanstack/react-virtual`, `@dnd-kit`, `lucide-react`
- **Testing**: `cargo test` (Rust workspace) and Vitest + `jsdom` (TypeScript/UI)

## Directory Structure

```text
kuro/
├── .github/workflows/release.yml   # Linux AppImage & Windows NSIS release workflow
├── electron/                       # Electron main process, preloads, & integrations
│   ├── main.ts                     # Main/mini windows, tray, IPC handlers, art:// protocol
│   ├── preload.ts                  # Main window contextBridge (window.playerAPI)
│   ├── miniPreload.ts              # Mini-player contextBridge
│   ├── ytmusic.ts                  # YouTube Music InnerTube client & local stream proxy
│   ├── ytPlayerWindow.ts           # Hidden BrowserWindow for YouTube Music playback
│   ├── ytPreload.ts                # YouTube Music player page bridge
│   └── enrichment.ts               # LRCLIB lyrics & MusicBrainz/Cover Art Archive lookup
├── native-core/                    # Rust N-API addon & audio worker workspace
│   ├── Cargo.toml
│   ├── src/
│   │   ├── lib.rs                  # N-API exports (init_core, library, playback, playlists, MPRIS)
│   │   ├── types.rs                # Shared DTOs serialized to/from JS
│   │   ├── audio/                  # AudioWorkerClient (stdin/stdout JSON-line IPC)
│   │   ├── db/                     # SQLite database & schema.sql
│   │   ├── library/                # LRC parser, M3U8/PLS I/O, smart playlists, tag writer
│   │   ├── os/                     # Linux MPRIS D-Bus server
│   │   └── scanner/                # Folder scanner, metadata/art extraction, R128 loudness, watcher
│   └── audio-worker/               # Standalone libmpv audio engine binary
│       ├── Cargo.toml
│       └── src/                    # main.rs, engine.rs, mpv_ffi.rs, types.rs
├── src/                            # React + TypeScript UI
│   ├── main.tsx / App.tsx          # Main window entry
│   ├── miniplayer-main.tsx / MiniPlayerApp.tsx  # Mini-player entry
│   ├── store/                      # Zustand stores (library, player, queue, settings, toast, ytmusic)
│   ├── views/                      # Home, Songs, Albums, Artists, Genres, Composers, Radio, Playlist, Search, YouTubeMusic
│   ├── components/                 # TopBar, Sidebar, PlayerDock, StudioPanel, FullScreenPlayer, Drawers, Modals
│   ├── utils/                      # EQ presets, formatting, LRC parser, YT track helpers
│   └── types/player.ts             # Frontend TypeScript interfaces
├── index.html                      # Main window HTML
├── miniplayer.html                 # Mini-player HTML
├── package.json                    # Scripts, dependencies, electron-builder config
├── vite.config.ts                  # Vite multi-entry build config
└── vitest.config.mts               # Vitest test configuration
```

## Architecture

1. **Rust Native Core (`native-core`)**: Compiled to `electron/native/native_core.node` via `napi-rs`. Manages the SQLite library database (`library.sqlite3`), artwork cache (`art-cache`), filesystem watching, tag writing, smart playlists, M3U8/PLS import/export, and Linux MPRIS D-Bus integration.
2. **Audio Worker (`audio-worker`)**: Spawned as a child process by `native-core`. Wraps `libmpv` over FFI to provide gapless playback, crossfading, 10-band equalizer, Sound Check (R128/ReplayGain), playback speed, mono/balance DSP, and audio device selection.
3. **Electron Main & Preloads (`electron/`)**: Hosts the main window, mini-player window, system tray, `art://` custom protocol, and IPC bridges. Also integrates YouTube Music via `youtubei.js` + an ad-blocked hidden player window (`persist:ytmusic` session) and opt-in online enrichment (LRCLIB, MusicBrainz, Cover Art Archive).
4. **React UI (`src/`)**: Communicates with the main process exclusively through `window.playerAPI` exposed by `preload.ts` and `miniPreload.ts`.

## Prerequisites

- **Node.js** 20+ (CI uses Node 22) and **npm**
- **Rust** toolchain (`cargo`, `rustc`)
- **System libraries**:
  - **Linux**: `libmpv-dev`, `sqlite3` dev headers, `pkg-config`
  - **Windows**: MSYS2 UCRT64 `mingw-w64-ucrt-x86_64-mpv` and `mingw-w64-ucrt-x86_64-pkgconf` (with `PKG_CONFIG_PATH` pointing to UCRT64 `lib/pkgconfig`)

## Setup & Development

```bash
npm install
npm run dev
```

`npm run dev` builds `native-core` in debug mode, bundles `electron/*.ts` with `esbuild`, starts the Vite dev server on port `5173`, and launches Electron.

If `electron43` is not in your `PATH`, set `ELECTRON_BIN`:

```bash
ELECTRON_BIN=./node_modules/.bin/electron npm run dev
```

## Build, Typecheck & Test

```bash
# Typecheck frontend and Electron TypeScript
npm run typecheck

# Run all tests (Rust workspace + Vitest UI tests)
npm test
# Or individually:
npm run test:rust
npm run test:ui

# Production build (native release + Electron + Vite UI)
npm run build

# Package for Linux (AppImage / dir)
npm run pack
```

`npm run pack` supports `ELECTRON_DIST` (default `/usr/lib/electron43`) and `ELECTRON_VERSION` (default `43.8.9`).

## License

MIT
