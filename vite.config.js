import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { paginasDoSite } from './scripts/paginas.mjs'

export default defineConfig({
  // paginasDoSite: um HTML por página com a prévia certa no WhatsApp, e o sitemap.xml.
  plugins: [react(), paginasDoSite()],
})
