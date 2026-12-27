> **Out of date.** This file describes an earlier, smaller version of the prototype. Use `README.md` and `FEATURES.md` instead. For the MCP server, use `mcp-server/README.md`.

# MCP Server Setup on Windows

## 🚀 Complete Setup Instructions

### Step 1: Build the MCP Server

```bash
cd "D:\Aignite Consultants\RFQ_Prototype\mcp-server"
npm install
npm run build
```

Verify: Should create `dist/server.js`

### Step 2: Test with MCP Inspector (Optional)

```bash
# Terminal 1: Start Backend
npm run start --workspace=backend

# Terminal 2: Start MCP Inspector
cd "D:\Aignite Consultants\RFQ_Prototype\mcp-server"
npx @modelcontextprotocol/inspector node ./dist/server.js

# Browser should open: http://localhost:5173
# Test tools there, then press Ctrl+C to close
```

---

## 🔗 Connect to Claude Desktop

### 1. Find config file

**Windows Path**:
```
%APPDATA%\Claude\claude_desktop_config.json
```

**Full Path** (expand %APPDATA% to your username):
```
C:\Users\[YOUR_USERNAME]\AppData\Roaming\Claude\claude_desktop_config.json
```

### 2. Edit config file

**Current content** (before):
```json
{
  "mcpServers": {
    "some-other-server": {
      "command": "...",
      "args": ["..."]
    }
  }
}
```

**Add this entry** (after - merge it in):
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

**Full example** (with multiple servers):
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

### 3. Restart Claude Desktop

- Close Claude Desktop completely
- Wait 2 seconds
- Reopen Claude Desktop

### 4. Verify Connection

In Claude Desktop chat, type:
```
/list_tools
```

Expected: Should show "rfq-automation" server with 20+ tools listed.

Or try:
```
Check server health
```

Claude should use the `check_health()` tool.

---

## 🔗 Connect to Claude Code (VS Code Extension)

### 1. Create MCP config in project

Create file: `D:\Aignite Consultants\RFQ_Prototype\.claude\mcp.json`

**Content**:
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

### 2. Verify in Claude Code

- Open folder in VS Code: `D:\Aignite Consultants\RFQ_Prototype`
- Open Claude Code panel (Cmd+K or via extension)
- Look for "Connected MCP Servers" section
- Should show: `rfq-automation` ✅

### 3. Use in Chat

In Claude Code chat:
```
Login and show me RFQs
```

Claude should offer MCP tools automatically.

---

## ✅ Troubleshooting

### "Cannot find module '@modelcontextprotocol/sdk'"

```bash
cd "D:\Aignite Consultants\RFQ_Prototype\mcp-server"
npm install
```

### "MCP Server not connecting"

1. **Check if backend is running**:
   ```bash
   curl http://localhost:3001/api/health
   # Should respond with {"status":"ok","timestamp":"..."}
   ```

2. **Check MCP server startup**:
   ```bash
   cd "D:\Aignite Consultants\RFQ_Prototype\mcp-server"
   npm start
   # Should log: "[MCP] ... - MCP Server connected and ready!"
   ```

3. **Verify config path**:
   - For Claude Desktop: `%APPDATA%\Claude\claude_desktop_config.json`
   - Full path with username: `C:\Users\USERNAME\AppData\Roaming\Claude\claude_desktop_config.json`

4. **Verify file path in config**:
   - Use FULL PATH: `D:\Aignite Consultants\RFQ_Prototype\mcp-server\dist\server.js`
   - Use backslashes: `D:\\Aignite...` (escaped in JSON)
   - File must exist: Check that `dist/server.js` exists after `npm run build`

### "Tools not showing up"

1. Restart Claude Desktop/Code
2. Check config file syntax (use JSON validator)
3. Check server logs: `npm start` should show no errors

### "Tool call fails with 'Not authenticated'"

The first tool you call should be `auth_login`:
```
Login with superadmin@demo.example / demo
```

This gets the token for other tools.

---

## 🧪 Quick Test

### In Claude Desktop

```
You: "Login and list manufacturers"

Expected: Claude uses tools to:
  1. auth_login(superadmin@demo.example, demo)
  2. list_manufacturers()
  
Result: Shows JSON list of manufacturers
```

### In Claude Code

Same as above, but in the VS Code panel.

---

## 📂 File Locations (Full Paths)

**MCP Server**:
```
D:\Aignite Consultants\RFQ_Prototype\mcp-server\dist\server.js
```

**Claude Desktop Config**:
```
C:\Users\[USERNAME]\AppData\Roaming\Claude\claude_desktop_config.json
```

**Claude Code Config**:
```
D:\Aignite Consultants\RFQ_Prototype\.claude\mcp.json
```

**Backend API**:
```
http://localhost:3001/api
```

---

## 🔄 Development Workflow

### During Development

```bash
# Terminal 1: Backend
cd "D:\Aignite Consultants\RFQ_Prototype"
npm run start --workspace=backend

# Terminal 2: MCP Server (auto-rebuild on save)
cd "D:\Aignite Consultants\RFQ_Prototype\mcp-server"
npm run build
npm start

# Terminal 3: Claude Desktop / Inspector
# Just use Claude Desktop normally
```

### After Making Changes

```bash
# Rebuild MCP server
cd "D:\Aignite Consultants\RFQ_Prototype\mcp-server"
npm run build

# Restart Claude Desktop (or reload MCP Inspector)
```

---

## 🚀 Production Deployment

```bash
# Build everything
cd "D:\Aignite Consultants\RFQ_Prototype"
npm run build

# MCP server is ready at:
# D:\Aignite Consultants\RFQ_Prototype\mcp-server\dist\server.js

# Point Claude config to production backend:
# Change http://localhost:3001 to production URL in src/server.ts
```

---

**You're all set!** 🎉

After following these steps, Claude Desktop and Claude Code will have full access to RFQ automation via 62+ MCP tools.
