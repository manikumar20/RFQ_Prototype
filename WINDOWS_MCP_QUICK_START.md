> **Out of date.** This file describes an earlier, smaller version of the prototype. Use `README.md` and `FEATURES.md` instead. For the MCP server, use `mcp-server/README.md`.

# ⚡ Windows MCP Quick Start (5 Minutes)

## Copy-Paste Setup

### Step 1: Build MCP Server

```bash
cd "D:\Aignite Consultants\RFQ_Prototype\mcp-server"
npm install
npm run build
```

✅ Done when you see: `Successfully compiled`

---

### Step 2: Connect to Claude Desktop

#### Find Config File

**Press**: `Win + R` → Type:
```
%APPDATA%\Claude\claude_desktop_config.json
```

✅ Opens in Notepad

---

#### Edit Config

**Current content** (might look different):
```json
{
  "mcpServers": {
    "some-server": {
      "command": "...",
      "args": ["..."]
    }
  }
}
```

**Replace everything with**:
```json
{
  "mcpServers": {
    "rfq-automation": {
      "command": "node",
      "args": [
        "D:\\Aignite Consultants\\RFQ_Prototype\\mcp-server\\dist\\server.js"
      ]
    }
  }
}
```

✅ Save file (Ctrl+S)

---

#### Restart Claude Desktop

1. Close Claude Desktop completely (Alt+F4)
2. Wait 2 seconds
3. Reopen Claude Desktop

✅ Look for "🔌 Connected" in Claude settings

---

### Step 3: Verify Connection

**In Claude Desktop chat, type**:
```
Check server health
```

**Expected response**:
```
✅ Server Status:
{
  "status": "ok",
  "timestamp": "2026-12-27T..."
}
```

✅ **MCP Server Connected!**

---

## Full Windows Paths (Copy-Paste Ready)

### Config File Location
```
C:\Users\[YOUR_USERNAME]\AppData\Roaming\Claude\claude_desktop_config.json
```

### Server Executable
```
D:\Aignite Consultants\RFQ_Prototype\mcp-server\dist\server.js
```

### Backend API
```
http://localhost:3001/api
```

### Frontend URL
```
http://localhost:5173
```

---

## 3-Terminal Setup (Copy-Paste)

### Terminal 1: Backend
```bash
cd "D:\Aignite Consultants\RFQ_Prototype"
npm run start --workspace=backend
```

**Wait for**: `✓ Server running on http://localhost:3001`

---

### Terminal 2: Frontend
```bash
cd "D:\Aignite Consultants\RFQ_Prototype"
npm run dev --workspace=frontend
```

**Wait for**: `✓ Local: http://localhost:5173`

---

### Terminal 3: MCP Server
```bash
cd "D:\Aignite Consultants\RFQ_Prototype\mcp-server"
npm start
```

**Wait for**: `[MCP] ... - MCP Server connected and ready!`

---

## Test Commands (Copy-Paste in Claude Desktop)

### Test 1: Health Check
```
Check server health
```
✅ Should show server status

### Test 2: Login & List Manufacturers
```
Login and show me manufacturers
```
✅ Should login and display sample data

### Test 3: Create Manufacturer
```
Create a manufacturer named "Test Company" in USA
```
✅ Should create and return new ID

---

## ✅ Success Checklist

- [ ] `npm run build` completed in mcp-server folder
- [ ] Config file edited with correct path
- [ ] Claude Desktop restarted
- [ ] Backend running on :3001
- [ ] Frontend running on :5173
- [ ] MCP server started without errors
- [ ] "Check server health" works in Claude
- [ ] Can login via MCP

---

## 🆘 If Stuck

### "Cannot find file claude_desktop_config.json"

1. **Open Windows Explorer**
2. **Paste in address bar**:
   ```
   %APPDATA%\Claude
   ```
3. **Look for**: `claude_desktop_config.json`
4. **If missing**: Create new file with Notepad:
   - Right-click → New → Text Document
   - Rename to: `claude_desktop_config.json`
   - Paste the config content

### "MCP server not connecting"

1. **Check paths are correct**:
   ```
   D:\Aignite Consultants\RFQ_Prototype\mcp-server\dist\server.js
   ```
   (Should exist after `npm run build`)

2. **Backend running?**:
   ```bash
   curl http://localhost:3001/api/health
   ```
   (Should return: `{"status":"ok"}`)

3. **Restart Claude Desktop** (completely close, wait 3 sec, reopen)

### "Tools not showing up in Claude"

1. Click Claude settings (⚙️)
2. Look for "Connected MCP Servers"
3. Should show: `rfq-automation` ✅
4. If not: Claude didn't load config properly
   - Restart Claude Desktop
   - Verify config JSON syntax

---

## 📱 Done!

You can now:
- ✅ Login via Claude MCP
- ✅ Create RFQs via Claude
- ✅ List manufacturers, suppliers, products
- ✅ Assign RFQs to users
- ✅ All via natural language in Claude

**All 62 MCP tools are ready!**

---

**Questions?** See: `MCP_SETUP_WINDOWS.md` (detailed troubleshooting)
