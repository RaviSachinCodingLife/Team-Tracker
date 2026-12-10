# Takxila Connect (client)

React + TypeScript + Vite + MUI front end.

## Run locally
```bash
npm install
npm run dev        # http://localhost:5173 (proxies /api and /socket.io to http://localhost:5000)
npm run build      # type-check (tsc) + production build into dist/
npm run preview
```

## Deploy on Vercel
1. Import the repo. If the repo also contains the server, set **Root Directory** to `client`.
2. Framework preset: **Vite** (build command `npm run build`, output directory `dist`).
3. Add the environment variable `VITE_API_URL` = your backend address, for example `https://your-backend.onrender.com` (no `/api` needed).
4. Optional: `VITE_DEMO_HINT=true` shows the demo logins on the sign-in page.

`vercel.json` already contains the single-page-app rewrite and long-term caching for `/assets`.

## Logo
`public/logo.svg` (mark), `public/logo-full.svg` (mark + name), `public/favicon.svg`, plus PNG sizes, `manifest.webmanifest`
and `og-image.png` (link preview). The in-app logo is `src/components/Logo.tsx`; keep it in sync with `public/logo.svg`.
