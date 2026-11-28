# Cloudflare deployment

Pages serves the Vite build. The Pages Function under `frontend/functions/api` forwards
API requests through Cloudflare Tunnel to Express on port 4000 on the laptop. The browser
uses the Pages origin for both the frontend and API, including the Secure session cookie
and CSRF cookie. The React files can still load while the laptop is offline. Sign-in, demo
data and habit logging require the laptop, Express and the tunnel.

## First deployment

From the repository root in PowerShell, run `npm.cmd install`, `npm.cmd run build`,
`npx.cmd wrangler login` and `npx.cmd wrangler whoami`. Install the tunnel client with
`winget install Cloudflare.cloudflared`.

Run the following from `frontend` to create the Pages project.

```powershell
npx.cmd wrangler pages project create momentum --production-branch main --force
```

Use the returned HTTPS Pages origin for both `PUBLIC_APP_URL` and `CORS_ORIGINS` in
`backend/.env`. Set `NODE_ENV=production`, `PORT=4000`, `DEMO_MODE=true`,
`TRUST_PROXY=1`, `IN_PROCESS_SCHEDULER=true` and `DB_DRIVER=sqlite`. For the public
showcase, use `SQLITE_PATH=./data/pages.db` and `LOCAL_UPLOAD_DIR=./uploads/pages` so
the demo has its own storage. Git ignores the environment file, database and uploads.

Seed the new showcase database once from the repository root.

```powershell
$env:ALLOW_PRODUCTION_SEED = 'true'
try { node backend/dist/scripts/seed.js }
finally { Remove-Item Env:ALLOW_PRODUCTION_SEED }
```

## Restart after a reboot

In the first PowerShell window, run the backend from the repository root.

```powershell
Set-Location '<path-to-momentum>'
node backend/dist/server.js
```

In a second PowerShell window, check local health and run the tunnel. Keep both
processes running.

```powershell
Invoke-RestMethod http://localhost:4000/api/health
& 'C:\Program Files (x86)\cloudflared\cloudflared.exe' tunnel --url http://localhost:4000
```

A Quick Tunnel gets a new public hostname each time. In a third PowerShell window,
update the production Pages binding and deploy from `frontend` so Wrangler includes
the Functions directory. Enter the hostname as a full HTTPS URL when prompted.

```powershell
Set-Location '<path-to-momentum>\frontend'
npx.cmd wrangler pages secret put BACKEND_URL --project-name momentum
npx.cmd wrangler pages deploy dist --project-name momentum --branch main
```

Run `npm.cmd run build -w frontend` from the repository root before deploying changed
frontend source. Verify the new deployment at `/api/health` on the Pages origin. Opening
a React deep link relies on Pages' built-in SPA fallback. The Function runs only on
`/api` and `/api/*`.

A named tunnel with a configured Cloudflare DNS hostname keeps the same URL across
restarts. In that setup, run `cloudflared tunnel run momentum-api` after Express
starts and keep the existing Pages binding.
