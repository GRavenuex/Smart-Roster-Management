# Deployment Guide — GitHub, Supabase, Render & Vercel

## 1. GitHub Repository Setup

From `d:\smart roaster`:

```powershell
git init
git add .
git status   # Confirm NO .env files or secrets are staged!
git commit -m "Smart Roster Management System — Phases 1, 2 & 3 complete"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/smart-roster.git
git push -u origin main
```

## 2. Supabase Database Configuration

1. Confirm all 3 migrations are applied in order in **SQL Editor**:
   - `supabase/migrations/0001_initial_schema.sql`
   - `supabase/migrations/0002_rls_and_triggers.sql`
   - `supabase/migrations/0003_phase2_scheduling.sql`
2. Confirm `supabase/seed.sql` is loaded (`32` employees, `25` brands, `4` pods, `4` processes).
3. Confirm demo Operations Manager user exists in **Authentication → Users** with `profiles.role = 'operations_manager'`.
4. After deploying the frontend on Vercel, add your Vercel URL to **Authentication → URL Configuration**:
   - **Site URL:** `https://YOUR_APP.vercel.app`
   - **Redirect URLs:** `https://YOUR_APP.vercel.app/**`

## 3. Backend Deployment (Render)

The repo includes [render.yaml](file:///d:/smart%20roaster/render.yaml).

- **Root Directory:** `backend`
- **Build Command:** `npm ci && npm run build`
- **Start Command:** `npm start`
- **Health Check Path:** `/api/health`
- **Environment Variables:**
  ```env
  NODE_ENV=production
  PORT=5000
  SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
  SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_OR_ANON_KEY
  FRONTEND_URL=https://YOUR_APP.vercel.app
  ```
- Note: Render free-tier web services spin down after inactivity and may take 30–50 seconds for the first cold-start request.

## 4. Frontend Deployment (Vercel)

The repo includes [frontend/vercel.json](file:///d:/smart%20roaster/frontend/vercel.json) with SPA rewrites so direct refreshes on `/roster`, `/conflicts`, `/reports`, etc. work seamlessly.

- **Root Directory:** `frontend`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Environment Variables:**
  ```env
  VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
  VITE_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_OR_ANON_KEY
  VITE_API_BASE_URL=https://YOUR_RENDER_API.onrender.com/api
  ```
- After Vercel deploys, copy the final Vercel domain back into Render's `FRONTEND_URL` variable and redeploy Render so CORS allows the production origin.

## 5. Production Smoke Test Checklist

Test in an **Incognito** browser window:
1. `https://YOUR_RENDER_API.onrender.com/api/health` returns `200` with `supabaseConfigured: true`.
2. Open Vercel URL → `/login` loads cleanly with no console errors.
3. Log in with demo Operations Manager credentials.
4. Check `/dashboard`, `/employees`, `/brands`, `/pods`, `/processes`, `/assignments`, `/working-rules`, `/leaves-holidays`.
5. Open `/roster`, verify January 2027 loads, switch all 5 views, export CSV.
6. Open `/conflicts`, inspect a conflict & backup recommendations.
7. Open `/reports`, verify all 3 report tabs & download CSVs.
8. Refresh directly on `/reports` (verifies Vercel SPA rewrite).
9. Sign out and verify protected routes redirect to `/login`.
