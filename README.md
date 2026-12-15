# nubo-admin

The Nubo admin console: Vue 3 + TypeScript + Vite, shadcn-vue (Reka UI) and Tailwind v4. Management builds it on the
server (`npm run build` → `dist/`, copied to `static/html/admin`) and serves it at `/html/admin/` with hash routes
(`/html/admin/#/Profiles`).

```sh
npm ci
npm run dev          # Vite dev server (API calls go to the origin root, /api/...)
npm run build        # vue-tsc -b && vite build → dist/ (base /html/admin/, NUBO_ADMIN_BASE overrides it)
npm test             # Vitest
npm run lint         # ESLint
npm run check:plugin -- <pluginId>   # isolated check of one plugin copied to src/plugins/<pluginId>/
```

Plugins add pages through plugin API v2 (`nubo-admin-plugin.json` + `defineAdminPlugin`): see
[src/plugin-api/README.md](src/plugin-api/README.md). Management copies a plugin's v2 admin folder to
`src/plugins/<pluginId>/`, checks it and rebuilds; that folder is never committed.

Node: `^20.19.0 || >=22.12.0` (Vite 8). Browsers: Chrome/Edge 111+, Safari 16.4+, Firefox 128+.
