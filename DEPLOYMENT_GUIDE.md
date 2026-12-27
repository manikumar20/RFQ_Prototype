> **Out of date.** This file describes an earlier, smaller version of the prototype. Use `README.md` and `FEATURES.md` instead. For the MCP server, use `mcp-server/README.md`.

# RFQ Automation v2 - Deployment Guide

Complete guide to run locally and deploy to Railway.

---

## 🏃 LOCAL DEVELOPMENT (All 3 Apps)

### Prerequisites
- Node.js 20+
- PostgreSQL 12+ (local)
- Git

### Step 1: Create Local Database

```bash
# Create PostgreSQL database
createdb rfq_automation_v2

# Or using psql:
psql -U postgres -c "CREATE DATABASE rfq_automation_v2;"

# Verify:
psql -U postgres -l | grep rfq_automation_v2
```

### Step 2: Clone & Install

```bash
cd "D:\Aignite Consultants\RFQ_Prototype"
npm install
```

This installs both backend and frontend (monorepo).

### Step 3: Initialize Database

```bash
npm run db:init
```

**Expected output:**
```
Connected to database
Executing 01_roles.sql...
... (all 9 schema files)
Sample data loaded
✓ Database initialized successfully
```

### Step 4: Start Everything

**Terminal 1 (Backend - Port 3001):**
```bash
npm run start --workspace=backend
```

**Expected:**
```
✓ Database connected
✓ Server running on http://localhost:3001
✓ API: http://localhost:3001/api
✓ Health: http://localhost:3001/api/health

Demo credentials:
  Email: superadmin@demo.example
  Password: demo
```

**Terminal 2 (Frontend - Port 5173):**
```bash
npm run dev --workspace=frontend
```

**Expected:**
```
  VITE v7.x.x  ready in xxx ms

  ➜  Local:   http://localhost:5173/
```

**Terminal 3 (Optional - MCP Server):**
```bash
cd mcp-server
npm start
```

**Expected:**
```
[MCP] ... - MCP Server connected and ready!
```

### Step 5: Test Locally

**Browser**: http://localhost:5173

**Demo login**:
- Email: `superadmin@demo.example`
- Password: `demo`

✅ **You should see the dashboard with Manufacturers/Products/Suppliers tabs**

---

## 🚀 DEPLOY TO RAILWAY

Railway makes deployment super easy. No manual server configuration needed.

### Prerequisites
- Railway account (https://railway.app)
- GitHub account (optional but recommended)
- Neon database account (free PostgreSQL) or Railway PostgreSQL

---

## 📦 Database Setup (Neon - Recommended)

Neon provides free PostgreSQL tier.

### Step 1: Create Neon Database

1. Go to: https://neon.tech
2. Sign up (free)
3. Create new project: `rfq-automation`
4. Create database: `rfq_automation_v2`
5. Copy connection string:
   ```
   postgresql://user:password@ep-xxx.neon.tech/rfq_automation_v2
   ```

### Step 2: Initialize Neon Database

```bash
# Set DATABASE_URL to Neon connection string
export DATABASE_URL="postgresql://user:pass@ep-xxx.neon.tech/rfq_automation_v2"

# Or on Windows:
set DATABASE_URL=postgresql://user:pass@ep-xxx.neon.tech/rfq_automation_v2

# Run initialization
npm run db:init
```

✅ Schema and sample data now on Neon

---

## 🚂 Deploy Backend to Railway

### Option A: Via GitHub (Easiest)

**1. Push to GitHub:**
```bash
# Initialize git (if not already)
git init
git add .
git commit -m "Initial RFQ Automation v2 commit"
git remote add origin https://github.com/YOUR_USERNAME/rfq-automation-v2
git branch -M main
git push -u origin main
```

**2. Connect to Railway:**
1. Go to: https://railway.app/dashboard
2. Click "New Project" → "Deploy from GitHub"
3. Select your `rfq-automation-v2` repository
4. Railway auto-detects Node.js project

**3. Configure Backend Service:**
1. Select the `backend` folder
2. Set environment variables:

```env
NODE_ENV=production
PORT=3001
DATABASE_URL=postgresql://user:pass@ep-xxx.neon.tech/rfq_automation_v2
JWT_SECRET=your-random-secret-key-change-this
JWT_EXPIRES_IN=7d
CORS_ORIGIN=https://your-frontend-url.railway.app
ANTHROPIC_API_KEY=(optional - leave blank for demo)
ANTHROPIC_MODEL=claude-sonnet-4-5
FAST_MODEL=claude-haiku-5-5
CLAUDE_MAX_CONCURRENCY=4
```

**4. Deploy:**
- Railway auto-deploys on push
- Wait for green checkmark
- Note the generated URL: `https://your-backend-xxx.railway.app`

---

### Option B: CLI (If Preferred)

```bash
# Install Railway CLI
npm install -g @railway/cli

# Login to Railway
railway login

# Create new project
cd backend
railway init

# Set environment variables
railway variables set NODE_ENV=production
railway variables set DATABASE_URL="postgresql://user:pass@ep-xxx.neon.tech/rfq_automation_v2"
railway variables set JWT_SECRET="random-key-here"
railway variables set JWT_EXPIRES_IN="7d"
railway variables set CORS_ORIGIN="https://your-frontend-url.railway.app"

# Deploy
railway up
```

---

## 🎨 Deploy Frontend to Railway

**1. Build Frontend:**
```bash
npm run build --workspace=frontend
```

Creates `frontend/dist/` folder.

**2. Create Railway App for Frontend:**
1. Railway Dashboard → "New Project"
2. Click "Deploy from GitHub" (same repo)
3. Select `frontend` folder

**3. Configure Frontend Service:**

Add environment variable:
```env
VITE_API_URL=https://your-backend-xxx.railway.app
```

**4. Build Command:**
Railway should auto-detect, but verify:
```
npm install && npm run build --workspace=frontend
```

**5. Start Command:**
```
npm run preview --workspace=frontend
# Or use Railway's default static hosting
```

**6. Deploy:**
- Railway auto-deploys
- Wait for green checkmark
- Note the generated URL: `https://your-frontend-xxx.railway.app`

---

## 🔗 Connect Frontend ↔ Backend

After both are deployed on Railway:

**Update Frontend Environment:**
1. Backend URL: `https://your-backend-xxx.railway.app`
2. Frontend environment variable (already set):
   ```
   VITE_API_URL=https://your-backend-xxx.railway.app
   ```

**Update Backend CORS:**
1. Backend environment variable:
   ```
   CORS_ORIGIN=https://your-frontend-xxx.railway.app
   ```

**Redeploy both** (or just update env vars - Railway auto-redeploys)

---

## ✅ Verify Deployment

### Test Backend
```bash
curl https://your-backend-xxx.railway.app/api/health
# Should return: {"status":"ok","timestamp":"..."}
```

### Test Frontend
1. Open: `https://your-frontend-xxx.railway.app`
2. Should see login page
3. Try demo login: `superadmin@demo.example` / `demo`
4. Should see dashboard

### Test API Integration
In frontend, try creating a manufacturer:
1. Login successful ✅
2. Click "Manufacturers" tab ✅
3. Enter manufacturer name and country ✅
4. Click "Create" ✅
5. New manufacturer appears in list ✅

✅ **Deployment successful!**

---

## 🌍 Production Checklist

Before going live:

- [ ] Database initialized on Neon
- [ ] Backend environment variables set:
  - `NODE_ENV=production`
  - `DATABASE_URL` (Neon connection)
  - `JWT_SECRET` (strong random key)
  - `CORS_ORIGIN` (frontend URL)
- [ ] Frontend environment variables set:
  - `VITE_API_URL` (backend URL)
- [ ] Both deployed to Railway
- [ ] Health check passes
- [ ] Demo login works
- [ ] Can create manufacturers/suppliers
- [ ] SSL/HTTPS working (Railway default)
- [ ] Database backups configured (Neon)

---

## 🔐 Security Checklist

### Environment Variables
- [ ] `JWT_SECRET` is strong (32+ chars, random)
- [ ] No hardcoded secrets in code
- [ ] Use `.env.example` for template
- [ ] `.env` files not in git

### Database
- [ ] PostgreSQL password is strong
- [ ] Neon database requires authentication
- [ ] Backups enabled (Neon auto-backups)
- [ ] Only connect from Railway IPs

### API
- [ ] CORS_ORIGIN restricted to your frontend
- [ ] No debug logging in production
- [ ] Rate limiting can be added later

### Secrets Management
```bash
# DO NOT commit .env
echo ".env" >> .gitignore
git add .gitignore
git commit -m "Ignore .env files"

# Use Railway Variables UI instead
```

---

## 🚂 MCP Server Deployment (Optional)

MCP server can run on Railway too, or locally.

### Local MCP Server
```bash
cd mcp-server
npm install
npm run build
npm start
```

Logs output to stderr, works with Claude Desktop/Code.

### Railway MCP Server
1. Same as backend setup
2. Set environment variable:
   ```env
   VITE_API_URL=https://your-backend-xxx.railway.app
   ```
3. Deploy
4. Update Claude Desktop config to point to Railway URL

---

## 📊 Scaling Considerations

### Database
- Neon free tier: 3 GB storage, sufficient for MVP
- Upgrade when approaching limits

### Backend
- Railway free tier: 500 hours/month per service
- Backend runs continuously: 730 hours/month
- **Need to upgrade to paid for 24/7 uptime**

### Frontend
- Static site hosting is free tier friendly
- Or upgrade to Hobby Plan ($5/month)

---

## 💰 Cost Estimate (Monthly)

| Service | Free | Paid |
|---------|------|------|
| Neon Database | ✅ 3GB | $15+ for more |
| Railway Backend | 500h/mo | $5-50 (Hobby+) |
| Railway Frontend | Included | Included |
| **Total** | Limited | ~$20-65/mo |

For 24/7 uptime → Upgrade Railway to Hobby Plan ($5/month each service).

---

## 📱 CI/CD Pipeline (Optional)

Railway auto-deploys on git push:

1. **Git Push**:
   ```bash
   git add .
   git commit -m "Feature: add suppliers"
   git push origin main
   ```

2. **Railway Auto-Builds**:
   - Triggers on push
   - Runs build command
   - Runs tests (if `npm test`)
   - Deploys if successful

3. **Automatic Deployment**:
   - Backend updated
   - Frontend updated
   - Database migrations run

No manual deployment needed!

---

## 🔄 Database Migrations

### Local
```bash
npm run db:migrate --workspace=backend
```

### Production (Neon)
Migrations run automatically via initialization.

For new migrations in future:
1. Create migration file in `backend/config/migrations/`
2. Run: `npm run db:migrate`
3. Commit and push
4. Railway will apply on startup

---

## 🆘 Troubleshooting Deployment

### "Backend can't connect to database"
```bash
# Verify DATABASE_URL format
# Should be: postgresql://user:pass@host/database

# Test connection:
psql "postgresql://user:pass@host/database" -c "SELECT 1"
```

### "Frontend shows blank page"
1. Check browser console (F12)
2. Verify `VITE_API_URL` env variable
3. Check CORS_ORIGIN on backend
4. Restart frontend build

### "CORS error in frontend"
1. Check backend `CORS_ORIGIN` setting
2. Must match frontend URL exactly
3. Update in Railway variables
4. Restart backend

### "Port already in use"
Railway assigns ports automatically.
Local: Use different ports if needed.

### "Build fails on Railway"
1. Check build logs in Railway dashboard
2. Verify `npm run build` works locally
3. Check all env variables set
4. Restart build

---

## 📚 Next: Post-Deployment

After successful deployment:

1. **Monitor**: Set up Railway alerts
2. **Phase 2**: Deploy RFQ workflow features
3. **Phase 3**: Add document upload
4. **Phase 4**: Enable Claude AI matching
5. **Phase 5**: Email integration

---

## 🎯 Quick Command Reference

### Local Development
```bash
npm install                           # Install all
npm run db:init                      # Initialize database
npm run start --workspace=backend    # Start backend
npm run dev --workspace=frontend     # Start frontend
```

### Production (Railway)
```bash
git push origin main                 # Trigger auto-deploy
# Check Railway dashboard for status
```

### Environment Variables
**Local**: `.env` file in `backend/config/`
**Railway**: Variables UI in dashboard

### Logs
**Local**: Terminal output
**Railway**: Dashboard → Service → Logs

---

## ✅ Deployment Complete When

- ✅ Backend URL working
- ✅ Frontend URL working
- ✅ Database initialized
- ✅ Demo login works
- ✅ Can create manufacturers
- ✅ All 3 components connected

---

**You're ready to deploy!** 🚀

See `WINDOWS_MCP_QUICK_START.md` for MCP setup.
