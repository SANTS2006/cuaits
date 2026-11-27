import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const spaPath = (url = '') => {
  const path = url.split('?')[0]
  return !path.startsWith('/api') && !path.startsWith('/@') && !path.startsWith('/src') && !path.includes('.')
}

const spaCheckoutReturn = () => ({
  name: 'spa-checkout-return',
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      if (spaPath(req.url || '') && req.method !== 'GET' && req.method !== 'HEAD') req.method = 'GET'
      next()
    })
  },
  configurePreviewServer(server) {
    server.middlewares.use((req, _res, next) => {
      if (spaPath(req.url || '') && req.method !== 'GET' && req.method !== 'HEAD') req.method = 'GET'
      next()
    })
  },
})

export default defineConfig({
  appType: 'spa',
  plugins: [spaCheckoutReturn(), react()],
  server: {
    allowedHosts: [
      'localhost',
      '127.0.0.1',
      'alberta-nonesthetic-nonprobably.ngrok-free.dev',
    ],
  },
})
