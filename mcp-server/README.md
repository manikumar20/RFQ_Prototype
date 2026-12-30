# RFQ Automation MCP server

Lets Claude work with the RFQ prototype through 57 tools. It calls the app's API as the signed-in user, so that user's permissions apply. It never touches the database directly.

## Set up

1. Start the app: run `npm run dev` in `d:\Aignite Consultants\RFQ_Prototype` and leave it running.
2. Build this server once, and again after any change to it:

   ```
   cd "d:\Aignite Consultants\RFQ_Prototype\mcp-server"
   npm install
   npm run build
   ```

Claude starts the server itself. Running `npm start` by hand only shows a "Ready" line and then waits.

## Connect Claude Code (terminal or VS Code)

The file `.mcp.json` in the project folder already holds the settings. Open the project folder, start a new Claude Code session, and approve `rfq-automation` when asked. Type `/mcp` to check it.

## Connect Claude Desktop

1. Open **Settings > Developer > Edit Config**.
2. Add the `rfq-automation` block from `.mcp.json` inside `mcpServers`, and save.
3. Quit Claude Desktop fully from the system tray and open it again.

## Sign-in

`RFQ_EMAIL` and `RFQ_PASSWORD` in the settings choose who Claude works as. The default is the demo admin. User and mailbox tools need `superadmin@demo.example`. Leave both out to sign in with the `auth_login` tool instead.

Never put a real password in `.mcp.json`.

## Confirmation

Every tool that changes something asks first. If the Claude app can show a prompt, you answer there. If not, the tool returns a one-time code and does nothing until Claude calls it again with that code after you say yes. The code works once, for the same values only, and expires after 10 minutes. Keep Claude's own permission prompts on for these tools as well.

## Test with MCP Inspector

```
npx @modelcontextprotocol/inspector node "d:\Aignite Consultants\RFQ_Prototype\mcp-server\dist\server.js"
```

## Approved tools that were not built

| Tool | Why |
|---|---|
| `update_rfq_status` | The app changes status only through the workflow |
| `supersede_line_items`, `split_line_item`, `commit_rfq_drafts` | The app does these by itself |
| `reject_product_match` | The app has no reject action |
| `start_supplier_matching` | `start_product_matching` does both |
| `analyze_rfq_document`, `re_extract_rfq_document` | Reading starts on upload; use `choose_rfq_template` with `reextract` to read again |
| `suggest_template_fields` | Needs a file upload, which stays in the app |

There are no delete tools. There is also no tool to approve or reject: a person does that in the app.
