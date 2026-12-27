> **Out of date.** This file describes an earlier, smaller version of the prototype. Use `README.md` and `FEATURES.md` instead. For the MCP server, use `mcp-server/README.md`.

# Phase 1 Testing Guide

## ✅ What's Built

**Backend:**
- PostgreSQL database with 9 tables
- Express API with authentication, users, manufacturers, products, suppliers
- JWT-based session management
- Error handling & middleware
- Sample data seeding

**Frontend:**
- React with Vite build
- Authentication context & routing
- Login page
- Dashboard with tabs for masters (users, manufacturers, products, suppliers)
- API service integration
- Responsive Tailwind CSS styling

## 🚀 Setup & Run

### Step 1: Create PostgreSQL Database

```bash
# Using psql
createdb rfq_automation_v2

# Or using command line
psql -U postgres -c "CREATE DATABASE rfq_automation_v2;"
```

Verify:
```bash
psql -U postgres -l | grep rfq_automation_v2
```

### Step 2: Install Dependencies

```bash
npm install
```

This installs both backend and frontend (monorepo workspaces).

### Step 3: Initialize Database

```bash
npm run db:init
```

**Expected Output:**
```
✓ Connected to database
✓ Executing 01_roles.sql...
✓ Executing 02_auth.sql...
... (all 9 schema files)
✓ Sample data loaded
✓ Database initialized successfully
```

If it fails:
- Check DATABASE_URL in `backend/config/.env`
- Verify PostgreSQL is running
- Check database user permissions

### Step 4: Start Backend

```bash
npm run start --workspace=backend
# or:
cd backend && npm run dev
```

**Expected Output:**
```
✓ Database connected
✓ Server running on http://localhost:3001
✓ API: http://localhost:3001/api
✓ Health: http://localhost:3001/api/health

Demo credentials:
  Email: superadmin@demo.example
  Password: demo
```

### Step 5: Start Frontend (New Terminal)

```bash
npm run dev --workspace=frontend
# or:
cd frontend && npm run dev
```

**Expected Output:**
```
  VITE v7.x.x  ready in xxx ms

  ➜  Local:   http://localhost:5173/
  ➜  press h + enter to show help
```

### Step 6: Open in Browser

Go to: **http://localhost:5173**

---

## 🧪 Testing Checklist

### 1️⃣ Login Flow ✅

- [ ] Login page displays with demo credentials pre-filled
- [ ] Can type email and password
- [ ] "Sign In" button works
- [ ] After successful login, redirected to /dashboard
- [ ] No errors in browser console
- [ ] Token visible in localStorage (DevTools → Application → Local Storage)

**Command Line Test:**
```bash
curl -X POST http://localhost:3001/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"superadmin@demo.example","password":"demo"}'
```

Expected response:
```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "id": 1,
    "name": "Super Admin Demo",
    "email": "superadmin@demo.example",
    "role": 1
  }
}
```

### 2️⃣ Dashboard Display ✅

- [ ] Welcome message shows "Welcome, Super Admin Demo"
- [ ] "Logout" button visible
- [ ] Tabs visible: Manufacturers, Products, Suppliers, Users
- [ ] No errors in console

**Expected User Info:**
- Role 1 = Super Admin (can see Users tab)
- Role 2 = Admin (no Users tab)
- Role 3 = User (no Users tab, view-only on other tabs)

### 3️⃣ Manufacturers Tab ✅

- [ ] Click "Manufacturers" tab
- [ ] Table loads with sample data (Siemens, ABB, Schneider, GE, Mitsubishi)
- [ ] Can see columns: Name, Country, Status
- [ ] "Create Manufacturer" form visible (name, country fields)
- [ ] Can enter new manufacturer name and country
- [ ] "Create" button works
- [ ] New manufacturer appears in table
- [ ] No errors in console

**Test New Manufacturer:**
- Name: "Test Mfg"
- Country: "USA"
- Expected: Appears in table immediately

### 4️⃣ Suppliers Tab ✅

- [ ] Click "Suppliers" tab
- [ ] Table loads with sample data (5 suppliers)
- [ ] Can see columns: Name, Email, Country, Status
- [ ] "Create Supplier" form visible (name, email, country)
- [ ] Can create new supplier
- [ ] New supplier appears in table

**Test New Supplier:**
- Name: "Test Supplier"
- Email: "test@supplier.com"
- Country: "UAE"

### 5️⃣ Products Tab ✅

- [ ] Click "Products" tab
- [ ] Table loads with sample data (5 products)
- [ ] Can see: Description, Category, Model
- [ ] No create form (view-only as User)

### 6️⃣ Users Tab (Super Admin Only) ✅

- [ ] Click "Users" tab
- [ ] Table loads with 3 demo users
- [ ] Can see: Name, Email, Role
- [ ] Show roles: "Super Admin", "Admin", "User"

### 7️⃣ Logout ✅

- [ ] Click "Logout" button
- [ ] Redirected to /login
- [ ] Token removed from localStorage
- [ ] Can log in again with another role

**Test with Other Roles:**
```
Admin:    admin@demo.example / demo
User:     user@demo.example / demo
```

### 8️⃣ Role-Based Access ✅

**Super Admin (superadmin@demo.example):**
- [ ] See Users tab
- [ ] Can create manufacturers
- [ ] Can create suppliers

**Admin (admin@demo.example):**
- [ ] No Users tab
- [ ] Can create manufacturers
- [ ] Can create suppliers

**User (user@demo.example):**
- [ ] No Users tab
- [ ] Can view manufacturers (view-only)
- [ ] Can view suppliers (view-only)
- [ ] Can view products (view-only)
- [ ] See "view-only access" message

---

## 🔍 API Testing (Using curl or Postman)

### Test All Endpoints

#### Health Check
```bash
curl http://localhost:3001/api/health
# Expected: {"status":"ok","timestamp":"..."}
```

#### Login
```bash
curl -X POST http://localhost:3001/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"superadmin@demo.example","password":"demo"}'
# Save the token from response
export TOKEN="eyJ..."
```

#### Get Current User
```bash
curl -H "Authorization: Bearer $TOKEN" http://localhost:3001/api/auth/me
# Expected: User object
```

#### List Manufacturers
```bash
curl -H "Authorization: Bearer $TOKEN" \
  http://localhost:3001/api/manufacturers
# Expected: { manufacturers: [...], page: 1, pageSize: 20 }
```

#### Create Manufacturer
```bash
curl -X POST http://localhost:3001/api/manufacturers \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"New Mfg","country":"Canada"}'
# Expected: 201 Created with manufacturer object
```

#### List Users (Super Admin only)
```bash
curl -H "Authorization: Bearer $TOKEN" \
  http://localhost:3001/api/users
# Expected: { users: [...], total: 3, pages: 1 }
```

---

## 🚨 Troubleshooting

### "Database connection failed"
- Check PostgreSQL is running: `psql -U postgres -d rfq_automation_v2 -c "SELECT 1"`
- Check DATABASE_URL in `backend/config/.env`
- Try: `createdb rfq_automation_v2` again

### "Port 3001 already in use"
```bash
# Find process using port 3001
lsof -i :3001
# Kill it
kill -9 <PID>
# Or change PORT in .env
```

### "Port 5173 already in use"
```bash
npm run dev --workspace=frontend -- --port 5174
# Or use Vite config to change
```

### "Blank page on frontend"
- Check browser console (F12) for errors
- Check Network tab → XHR calls
- Verify backend is running (http://localhost:3001/api/health)
- Clear browser cache (Ctrl+Shift+Delete)

### "Login fails with 'Invalid email or password'"
- Verify DATABASE_URL and database has sample data
- Try: `npm run db:reset` to reload sample data
- Check backend logs for SQL errors

### "CORS error"
- Verify CORS_ORIGIN in `backend/config/.env` includes `http://localhost:5173`
- Restart backend after changing .env

---

## ✨ What Works in Phase 1

| Feature | Endpoint | Status |
|---------|----------|--------|
| Login | POST /api/auth/login | ✅ Works |
| Get Me | GET /api/auth/me | ✅ Works |
| Logout | POST /api/auth/logout | ✅ Works |
| List Users | GET /api/users | ✅ Works (Super Admin only) |
| List Manufacturers | GET /api/manufacturers | ✅ Works |
| Get Manufacturer | GET /api/manufacturers/:id | ✅ Works |
| Create Manufacturer | POST /api/manufacturers | ✅ Works (Admin+) |
| Update Manufacturer | PATCH /api/manufacturers/:id | ✅ Ready (not in UI) |
| Delete Manufacturer | DELETE /api/manufacturers/:id | ✅ Ready (not in UI) |
| List Products | GET /api/products | ✅ Works |
| Create Product | POST /api/products | ✅ Ready (not in UI) |
| List Suppliers | GET /api/suppliers | ✅ Works |
| Create Supplier | POST /api/suppliers | ✅ Works (Admin+) |
| Health Check | GET /api/health | ✅ Works |

---

## 📊 Database Verification

```bash
# Connect to database
psql -U postgres -d rfq_automation_v2

# Check tables
\dt
# Expected: 9 tables (auth_users, rfqs, rfq_line_items, manufacturers, products, suppliers, etc.)

# Check sample data
SELECT * FROM auth_users;
# Expected: 3 users

SELECT * FROM manufacturers;
# Expected: 5 manufacturers

SELECT * FROM suppliers;
# Expected: 5 suppliers

# Exit
\q
```

---

## 🎯 Success Criteria

**Phase 1 is Complete when:**
- ✅ All 8 testing sections pass
- ✅ No errors in console (warnings OK)
- ✅ All API endpoints respond correctly
- ✅ Database has sample data
- ✅ Login/logout works
- ✅ Role-based access control works
- ✅ Create manufacturers and suppliers works

---

## 📝 Notes for User

If testing reveals issues:
1. **Backend issue?** → Check server output logs
2. **Database issue?** → Verify PostgreSQL connection
3. **Frontend issue?** → Check browser console (F12)
4. **API issue?** → Test with curl/Postman first

After Phase 1 passes, we move to **Phase 2: RFQ Core** (create, list, detail, assign).

---

**Next Command**: After verification, type:
```bash
npm run dev
# Then visit http://localhost:5173
```

Good luck! 🚀
