# Nasir Jump Cotton Godown — GPS & Face ID Attendance System

A mobile-first attendance and anti-bunking system built for **Nasir Jump Cotton Godown** with strict **GPS Geofencing**, **128-D Face Recognition**, **Active Liveness Detection** (blink / head-turn check to block photo spoofing), and a full **Manager Dashboard** with CSV/Excel export and cheat-attempt audit logging.

Supports both **Vercel + Free PostgreSQL (Neon / Supabase)** for 24/7 permanent HTTPS hosting and **local SQLite** for offline PC testing.

---

## Deploy 100% Free & Permanently on Vercel (Recommended)

### Step 1: Push This Folder to GitHub
```powershell
git init
git add .
git commit -m "Initial Nasir Jump Attendance System"
```
Create a free GitHub repository (private or public) and push your code to it.

### Step 2: Import into Vercel
1. Go to [vercel.com](https://vercel.com) → **Add New… → Project** → import your GitHub repository.
2. Leave the build settings as default (`vercel.json` is already configured automatically!).
3. Click **Deploy**.

### Step 3: Attach a Free PostgreSQL Database (2 clicks)
1. Inside your Vercel project, open the **Storage** tab → **Create Database** → choose **Neon** (Serverless Postgres, free tier — 512 MB storage, never sleeps) → click **Connect to Project**.
   - *(Alternatively, create a free database at [neon.tech](https://neon.tech) or [supabase.com](https://supabase.com), copy the connection string, and add it in Vercel → **Settings → Environment Variables** as `DATABASE_URL`.)*
2. Click **Deployments → Redeploy** once so Vercel picks up `DATABASE_URL`.

That's it! You now have a permanent, free, 24/7 HTTPS link like `https://nasir-jump-attendance.vercel.app` where Camera (Face ID) and GPS work on every worker's Android & iPhone!

### Optional Environment Variables
| Variable | Default | Description |
| :--- | :--- | :--- |
| `DATABASE_URL` | *(local SQLite if unset)* | PostgreSQL connection URL from Neon / Supabase / Vercel Storage |
| `GODOWN_TIMEZONE` | `Asia/Karachi` | Timezone used for shift timings & daily attendance dates |
| `ADMIN_INITIAL_PASSWORD` | `nasir1234` | Initial manager password on first database initialization |

---

## Running Locally on PC (SQLite)

```powershell
npm.cmd run build
npm.cmd start
```
- **Worker Portal:** `http://localhost:3001`
- **Manager Dashboard:** `http://localhost:3001/#/admin` *(default password: `nasir1234`)*
- **Temporary HTTPS Tunnel (if testing on phone from PC):** `npm.cmd run tunnel`

---

## First-Time Setup Checklist for Nasir Jump

1. Open **Manager** (`/#/admin`) and sign in with `nasir1234`.
2. Go to **Godown GPS** tab:
   - Stand at Nasir Jump Cotton Godown and tap **Use My Current Location** (or click/drag the green pin on the map).
   - Set your allowed radius (e.g. `75m`–`100m`), shift timings (`08:00`–`18:00`), and click **Save Godown Settings**.
   - Change the manager password immediately.
3. Go to **Workers & Face ID** tab:
   - Add each worker and scan **3 face angles** (straight, slight left, slight right).
4. Share your permanent Vercel HTTPS link with workers and have them tap **Add to Home Screen** on their phone!
