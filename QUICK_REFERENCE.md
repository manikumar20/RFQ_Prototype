> **Out of date.** This file describes an earlier, smaller version of the prototype. Use `README.md` and `FEATURES.md` instead. For the MCP server, use `mcp-server/README.md`.

# ⚡ Quick Reference Card

## 🏃 Run Locally (3 Commands)

```bash
# Terminal 1: Backend (:3001)
npm run start --workspace=backend

# Terminal 2: Frontend (:5173)
npm run dev --workspace=frontend

# Terminal 3: MCP Server (optional)
cd mcp-server && npm start
```

**URLs:**
- 🌐 Frontend: http://localhost:5173
- 🔌 Backend: http://localhost:3001
- 🤖 MCP: Ready for Claude Desktop

**Demo Login:**
- Email: `superadmin@demo.example`
- Password: `demo`

---

## 🚀 Deploy to Railway

### Database (Neon)
1. https://neon.tech → Create account & database
2. Copy connection string
3. Run: `npm run db:init` with DATABASE_URL set

### Backend
1. Push to GitHub
2. Railway → "New Project" → Select `backend` folder
3. Set env vars:
   ```
   DATABASE_URL=postgresql://...
   JWT_SECRET=your-random-key
   CORS_ORIGIN=https://your-frontend-url.railway.app
   ```
4. Deploy automatically

### Frontend
1. Set env var:
   ```
   VITE_API_URL=https://your-backend-url.railway.app
   ```
2. Deploy automatically

✅ Done! Both live at Railway URLs.

---

## 📂 Project Structure

```
D:\Aignite Consultants\RFQ_Prototype\
├── backend/              # Express API (:3001)
│   ├── src/             # TypeScript source
│   ├── config/          # Database schemas, .env
│   └── package.json
│
├── frontend/            # React app (:5173)
│   ├── src/            # React components
│   ├── index.html
│   └── package.json
│
├── mcp-server/         # MCP server for Claude
│   ├── src/            # 62 MCP tools
│   ├── dist/           # Compiled (after npm run build)
│   └── package.json
│
└── package.json        # Monorepo root
```

---

## 🔑 Environment Variables

### Backend (`backend/config/.env`)
```env
NODE_ENV=development
PORT=3001
DATABASE_URL=postgresql://user:pass@localhost/rfq_automation_v2
JWT_SECRET=your-secret-key
JWT_EXPIRES_IN=7d
CORS_ORIGIN=http://localhost:5173
```

### Production (Railway)
```env
NODE_ENV=production
DATABASE_URL=postgresql://user:pass@neon.tech/db
JWT_SECRET=random-strong-key
CORS_ORIGIN=https://your-frontend.railway.app
```

---

## 📋 Common Commands

| Command | Purpose |
|---------|---------|
| `npm install` | Install all dependencies |
| `npm run db:init` | Initialize database with schema |
| `npm run db:reset` | Reset database (destructive!) |
| `npm run start --workspace=backend` | Start backend server |
| `npm run dev --workspace=frontend` | Start frontend dev server |
| `npm run build --workspace=frontend` | Build frontend for production |
| `npm run build` | Build both backend & frontend |
| `cd mcp-server && npm run build` | Build MCP server |
| `cd mcp-server && npm start` | Start MCP server |

---

## 🧪 Testing Checklist

### Local
- [ ] Database initializes without errors
- [ ] Backend starts on :3001
- [ ] Frontend starts on :5173
- [ ] Can log in with demo credentials
- [ ] Dashboard loads with tabs
- [ ] Can create manufacturer
- [ ] Can create supplier
- [ ] MCP server connects to Claude Desktop (optional)

### Railway
- [ ] Backend URL accessible
- [ ] Frontend URL accessible
- [ ] Health check passes: `curl backend-url/api/health`
- [ ] Demo login works in production
- [ ] Can create items via frontend
- [ ] Database has data

---

## 🎯 Workflow Examples

### Create RFQ via MCP in Claude Desktop
```
"Create an RFQ for Saudi Aramco with closing date 2025-01-20"
```

### Create Manufacturer
```
"Create manufacturer Siemens in Germany"
```

### View RFQs
```
"Show me my RFQs"
```

---

## 🔗 Important URLs (Local)

| Service | URL |
|---------|-----|
| Frontend | http://localhost:5173 |
| Backend API | http://localhost:3001/api |
| Health Check | http://localhost:3001/api/health |
| Vite Preview | http://localhost:5173 |

---

## 🔗 Important URLs (Railway)

After deployment:

| Service | Format |
|---------|--------|
| Frontend | `https://your-frontend-xxx.railway.app` |
| Backend | `https://your-backend-xxx.railway.app` |
| Health | `https://your-backend-xxx.railway.app/api/health` |

---

## 🆘 Quick Fixes

| Issue | Fix |
|-------|-----|
| "Cannot connect to database" | Check DATABASE_URL in .env |
| "Port already in use" | Kill process: `lsof -i :3001` |
| "CORS error" | Update CORS_ORIGIN in backend .env |
| "MCP not connecting" | Restart Claude Desktop |
| "Blank frontend" | Check VITE_API_URL & browser console |
| "Cannot login" | Verify database initialized: `npm run db:init` |

---

## 📚 Documentation Files

| File | Content |
|------|---------|
| `README.md` | Phase 1 overview |
| `DEPLOYMENT_GUIDE.md` | Local + Railway deployment |
| `WINDOWS_MCP_QUICK_START.md` | MCP setup (5 min) |
| `MCP_SETUP_WINDOWS.md` | MCP detailed troubleshooting |
| `FEATURES.md` | All 143 features documented |
| `TESTING_PHASE_1.md` | Detailed testing guide |

---

## 🎓 Learning Path

1. **Run locally** (`npm run start`, `npm run dev`)
2. **Test features** (login, create items)
3. **Read FEATURES.md** (understand what's possible)
4. **Connect to MCP** (Claude Desktop)
5. **Deploy to Railway** (DEPLOYMENT_GUIDE.md)
6. **Share with team** (live URL)

---

## 💾 Database

### Local
```bash
createdb rfq_automation_v2
npm run db:init
```

### Production (Neon)
```bash
# Create on https://neon.tech
# Copy connection string
export DATABASE_URL="postgresql://..."
npm run db:init
```

---

## 🎯 Next Steps

- [ ] Run locally successfully
- [ ] Test all features
- [ ] Deploy to Railway
- [ ] Share team URL
- [ ] Phase 2: RFQ workflow UI
- [ ] Phase 3: Document upload
- [ ] Phase 4: AI matching

---

## 📞 Support

**Can't run locally?**
→ See `README.md` → TESTING_PHASE_1.md

**MCP issues?**
→ See `WINDOWS_MCP_QUICK_START.md`

**Deployment problems?**
→ See `DEPLOYMENT_GUIDE.md`

---

## 📊 Status

| Component | Status | Port/URL |
|-----------|--------|----------|
| Backend | ✅ Ready | :3001 |
| Frontend | ✅ Ready | :5173 |
| Database | ✅ Ready | PostgreSQL |
| MCP Server | ✅ Ready | Stdio |
| Docs | ✅ Complete | 7 files |

---

**You have everything you need to run and deploy!** 🚀
