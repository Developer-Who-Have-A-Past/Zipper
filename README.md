# Zipper

ZIP, split ZIP (.z01 … .z10 + .zip) and EPUB — create and extract, fully in the browser.

    npm install
    npm run dev       # website at http://localhost:5173
    npm run build     # static site in dist/

Next steps: wrap `dist/` with Tauri (Windows) and Capacitor (Android).
Core logic lives in `src/archive.ts` and is shared by all platforms.

## Windows app (Tauri v2)

Prerequisites: Rust (rustup), Microsoft C++ Build Tools, WebView2 (preinstalled on Win 10/11).

    npm install
    npx tauri icon path/to/logo.png   # generates src-tauri/icons/* incl. icon.ico (needed once)
    npm run tauri dev                 # run as desktop app
    npm run tauri build               # installer in src-tauri/target/release/bundle/
