import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { localApi } from './server/local.ts'

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'codex-local',
      configureServer(server) {
        server.middlewares.use(localApi())
      },
      configurePreviewServer(server) {
        server.middlewares.use(localApi())
      },
    },
  ],
  server: { host: '127.0.0.1', port: 3000, cors: false },
  preview: { host: '127.0.0.1', port: 3000, cors: false },
})
