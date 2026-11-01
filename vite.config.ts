import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// strictPort: a second dev server must fail, not slide onto 5200, the MCP bridge port.
export default defineConfig({ plugins: [react()], server: { strictPort: true } });
