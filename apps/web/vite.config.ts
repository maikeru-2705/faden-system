import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Development: Vite on 5173 passes the API and WebSocket on to the server on 8080.
export default defineConfig({
  root: __dirname,
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2022', sourcemap: false },
  server: {
    port: 5173,
    proxy: {
      // also the game socket of each campaign (/api/c/<id>/ws)
      '/api': { target: 'http://127.0.0.1:8080', ws: true },
    },
  },
})
