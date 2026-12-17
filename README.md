# Kuro

Local-first desktop music player built with a Rust native audio/library core (`libmpv` + `rusqlite` + `lofty`) and an Electron + React + TypeScript UI, with optional YouTube Music streaming and synced lyrics support.

## Prerequisites (Linux)

- **Node.js** 20+ and **npm**
- **Rust** toolchain (`cargo`, `rustc`)
- **System libraries**: `libmpv` (`mpv` dev headers), `sqlite3` dev headers, `pkg-config`

## Development

```bash
npm install
npm run dev
```

If your system does not have `electron43` in `PATH`, specify the Electron binary:

```bash
ELECTRON_BIN=./node_modules/.bin/electron npm run dev
```

## Build & Test

```bash
npm run typecheck
npm test
npm run build
```

## License

MIT
