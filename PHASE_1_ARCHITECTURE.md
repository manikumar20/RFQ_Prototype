> **Out of date.** This file describes an earlier, smaller version of the prototype. Use `README.md` and `FEATURES.md` instead. For the MCP server, use `mcp-server/README.md`.

# Phase 1 Architecture - Complete Build Plan

## What We've Built So Far ✅
- ✅ Database schema (9 SQL files, complete)
- ✅ Project structure
- ✅ Configuration files (.env, tsconfig)
- ✅ Utilities (error handling, DB client, JWT)
- ✅ BUILD_PROGRESS.md tracking

## What Remains for Phase 1 (AUTH-001 to USER-008 + MASTERS)

### Backend Infrastructure (Needed)
```
backend/src/
├── db/
│   └── auth/
│       └── authDb.ts               ← User CRUD functions
├── services/
│   ├── auth/
│   │   ├── jwt.ts                  ✅ Created
│   │   └── authService.ts          ← Login/logout logic
│   └── users/
│       └── usersService.ts         ← User management
├── middleware/
│   ├── auth.middleware.ts          ← JWT verification
│   └── errorHandler.ts             ← Error responses
├── routes/
│   ├── auth/
│   │   └── authRoutes.ts           ← POST /api/auth/login, /me, /logout
│   ├── users/
│   │   └── usersRoutes.ts          ← User CRUD endpoints
│   ├── manufacturers/
│   │   └── manufacturerRoutes.ts   ← Manufacturer CRUD
│   ├── products/
│   │   └── productRoutes.ts        ← Product CRUD
│   ├── suppliers/
│   │   └── supplierRoutes.ts       ← Supplier CRUD
│   └── index.ts                    ← Route aggregation
├── controllers/
│   ├── auth/
│   │   └── authController.ts       ← Request handlers
│   ├── users/
│   │   └── usersController.ts
│   ├── manufacturers/
│   │   └── manufacturerController.ts
│   ├── products/
│   │   └── productController.ts
│   └── suppliers/
│       └── supplierController.ts
├── types/
│   └── auth.ts                     ← TypeScript interfaces
├── validators/
│   ├── auth/
│   │   └── authValidators.ts       ← Input validation (Zod)
│   ├── users/
│   │   └── usersValidators.ts
│   └── masters/
│       └── mastersValidators.ts
├── app.ts                          ← Express app setup ✅ (started)
└── server.ts                       ← Server startup
```

### Frontend Structure (Needed)
```
frontend/src/
├── auth/
│   ├── AuthProvider.tsx            ← Context provider
│   ├── useAuth.ts                  ← Hook
│   └── authService.ts              ← API calls
├── config/
│   └── env.ts                      ← API endpoint config
├── constants/
│   ├── roles.ts                    ← Role constants
│   ├── api.ts                      ← Error codes
│   └── paths.ts                    ← Route paths
├── components/
│   ├── ui/                         ← Radix UI components
│   │   ├── button.tsx
│   │   ├── input.tsx
│   │   ├── card.tsx
│   │   └── ...
│   ├── layout/
│   │   ├── AppHeader.tsx           ← Top bar
│   │   ├── AppSidebar.tsx          ← Navigation
│   │   └── AppLayout.tsx           ← App wrapper
│   └── feedback/
│       └── PageStatus.tsx          ← Error/loading
├── pages/
│   ├── auth/
│   │   └── LoginPage.tsx           ← Login form
│   ├── dashboard/
│   │   └── DashboardPage.tsx       ← Home redirect
│   └── masters/
│       ├── UserPages.tsx           ← User list/create
│       ├── ManufacturerPages.tsx
│       ├── ProductPages.tsx
│       └── SupplierPages.tsx
├── routes/
│   ├── AuthGuard.tsx               ← Protected routes
│   ├── RoleGuard.tsx               ← Role checks
│   ├── PublicOnly.tsx              ← Redirect if logged in
│   └── AppRoutes.tsx               ← Route configuration
├── services/
│   ├── client.ts                   ← HTTP client
│   ├── authService.ts              ← Login/logout
│   ├── usersService.ts             ← User API
│   ├── manufacturerService.ts
│   ├── productService.ts
│   └── supplierService.ts
├── lib/
│   └── utils.ts                    ← Utility functions
├── App.tsx                         ← Root component
├── main.tsx                        ← Entry point
└── vite-env.d.ts                   ← Vite types
```

## Implementation Strategy

### **Option A: Expedited** (Recommended)
- Create all backend files in 3-4 large batches (don't split by file)
- Create essential frontend pages
- Test each feature as group completes
- **Time**: ~4-5 hours of coding

### **Option B: Detailed**
- Create individual files carefully
- More modular, easier to review
- **Time**: ~8-10 hours

### **Option C: Template Generator**
- I create a code generator script
- Generates auth/user CRUD boilerplate
- You fill in unique business logic
- **Time**: ~2 hours

## What Gets Tested in Phase 1

**E2E Flow:**
```
1. POST /api/auth/login (superadmin@demo.example / demo)
   ✓ Returns JWT token
   ✓ Token stored in frontend

2. GET /api/auth/me (with Bearer token)
   ✓ Returns current user

3. GET /api/users (super admin only)
   ✓ Lists all users with pagination

4. POST /api/manufacturers
   ✓ Create new manufacturer

5. GET /api/manufacturers/:id
   ✓ Retrieve manufacturer details

6. Frontend: Login → View Users → Create Manufacturer
   ✓ Login page renders
   ✓ Sidebar shows only admin links
   ✓ User list loads with data
   ✓ Create form validates and submits
```

## Decision Point

**What would you prefer?**

A) **Option A** - I'll build Phase 1 completely in 1-2 large batches, test it end-to-end, then show you what works and what to verify

B) **Option B** - Slower but more granular; we review each module as it's built

C) **Option C** - Create a generator that scaffolds boilerplate + sample business logic (fastest overall)

D) **Other** - Your preference on approach

---

**Recommendation**: **Option A** is fastest for getting to a working, testable state. We can then iterate on additional phases much faster.

Shall I proceed with **Option A**?
