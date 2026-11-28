# Zipper

ZIP, split ZIP (.z01 … .z10 + .zip) and EPUB — create and extract, fully in the browser.

    npm install
    npm run dev       # website at http://localhost:5173
    npm run build     # static site in dist/

Next steps: wrap `dist/` with Tauri (Windows) and Capacitor (Android).
Core logic lives in `src/archive.ts` and is shared by all platforms.
