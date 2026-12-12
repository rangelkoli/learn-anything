import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        // Tear down both sides of aborted SSE streams so the browser does not hang.
        configure: (proxy) =>
          proxy.on('proxyRes', (apiResponse, _request, response) => {
            apiResponse.on('error', () => response.destroy())
            response.on('close', () => {
              if (!response.writableEnded) apiResponse.destroy()
            })
          }),
      },
    },
  },
})
