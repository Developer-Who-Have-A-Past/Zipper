import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base "./" keeps asset paths relative so the same build works on a website,
// inside Tauri (Windows) and inside Capacitor (Android).
export default defineConfig({ plugins: [react()], base: "./" });
