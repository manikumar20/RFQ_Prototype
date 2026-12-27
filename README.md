# RFQ Automation prototype

A copy of the RFQ app with made-up sample data. It uses its own database. AI answers and email are simulated, and a yellow bar on every page says so. No email can leave the app.

## Start

Needs Node 20 or newer and a PostgreSQL database.

First time only:

```
npm install
```

Copy `.env.example` to `backend/config/.env` and set `DATABASE_URL` and `JWT_SECRET`. Then create the tables and sample data:

```
npm run db:init
npm run db:seed
```

Every time, from this folder:

```
npm run dev
```

Open http://localhost:5173. Stop with Ctrl+C.

## Sign in

The password is `demo` for all three.

| Email | Role | Can do |
|---|---|---|
| superadmin@demo.example | Super Admin | Everything, including users and the RFQ mailbox |
| admin@demo.example | Admin | All RFQs, suppliers, manufacturers, products, templates |
| user@demo.example | User | Only RFQs assigned to them |

## Try the full process

1. Sign in as admin and choose **Create RFQ**.
2. Open it. On **Details**, set the buyer email, the RFQ template and the assigned user, then save.
3. On **Documents**, choose **Add document** and pick `samples/rfq/test-set/04-pumps-spares-gbp.docx`.
4. Check **Line items**, then choose **Next: Match Suppliers**.
5. Go to **Profile** and choose **Connect Microsoft**. This is simulated.
6. Back on the RFQ, open **Enquiries**, choose **Preview**, then **Send enquiries**.
7. A simulated supplier reply appears within about two minutes.

To see emails become RFQs, sign in as super admin, open **Mailbox settings** on Incoming RFQs, connect Gmail or Microsoft, then choose **Check now**.

## What is simulated

| Part | In this prototype |
|---|---|
| Reading documents, matching help, reply summaries, field suggestions | A rule-based stand-in. Token counts and costs are estimates. It cannot read scans or images. |
| Microsoft and Gmail | Always simulated. Sent mail is kept in the `mock_mail_outbox` table. |

To use real Claude, set `AI_MODE=live` and `ANTHROPIC_API_KEY`. This costs money and has not been tested in this prototype.

## Other commands

| Command | Does |
|---|---|
| `npm run build` | Builds both halves |
| `npm run db:migrate` | Applies new database changes (also runs when the backend starts) |
| `npm run db:seed` | Adds missing sample data; keeps what is there |

## Status

See `FEATURES.md` for the test result of each feature. To use the app from Claude, see `mcp-server/README.md`.
