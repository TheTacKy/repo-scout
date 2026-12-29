import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  // Same origin as in production, so the page works on whichever port Vite picks.
  server: { proxy: { '/match': 'http://127.0.0.1:8000', '/issues': 'http://127.0.0.1:8000' } },
})
