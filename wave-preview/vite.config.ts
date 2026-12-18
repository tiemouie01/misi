import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  root: 'wave-preview',
  server: { fs: { allow: ['..'] } },
  resolve: { tsconfigPaths: true },
  plugins: [tailwindcss()],
})
