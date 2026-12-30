# RFQ Automation prototype

A copy of the RFQ app with made-up sample data. It uses its own database. AI answers and email are simulated by default, and a yellow bar on every page says which mode is on. No email leaves the app unless you turn real email on, see **Use your real Outlook**.

## Start

Needs Node 22.12 or newer and a PostgreSQL database.

First time only:

```
npm install
```

Copy `.env.example` to `backend/config/.env` and set `DATABASE_URL`, `JWT_SECRET` and `TOKEN_ENCRYPTION_KEY`. The server does not start without the key. Create one with:

```
node -p "require('crypto').randomBytes(32).toString('base64')"
```

Keep the key. Without it, saved mail connections cannot be read and have to be made again. Then create the tables and sample data:

```
npm run db:init
npm run db:seed
npm run db:demo
```

`db:demo` is optional. It adds seven sample RFQs, one at each step of the process, all assigned to user@demo.example.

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

## Show it quickly

After `npm run db:demo`, each sample RFQ is ready for one part of the demo. Search for its RFQ No.

| RFQ No. | Shows |
|---|---|
| DEMO-1001 | Checking the specification |
| DEMO-1002 | A shortlist waiting for the admin, and a supplier blocked by an expired certificate |
| DEMO-1003 | Approved enquiries, ready to send |
| DEMO-1004 | Quotes received, to be checked and confirmed |
| DEMO-1005 | Bids to compare and award |
| DEMO-1006 | An award waiting for the super admin |
| DEMO-1007 | A finished RFQ. Download its evidence pack on **Quotes & award** |

The **Dashboard** covers all of them.

## Try the full process

1. Sign in as admin and choose **Create RFQ**.
2. Open it. On **Details**, set the buyer email, the RFQ template and the assigned user, then save.
3. On **Documents**, choose **Add document** and pick `samples/rfq/test-set/04-pumps-spares-gbp.docx`.
4. Check **Line items**, then open **Spec review**. Compare each value with its source and verify or correct it. Mandatory fields (marked *) must be verified before you can go on.
5. Choose **Next: Match Suppliers**.
6. Go to **Profile** and choose **Connect Microsoft**. This is simulated unless real email is on.
7. On **Suppliers**, each supplier shows Eligible, Review or Blocked with the reason. Tick suppliers, save, then choose **Submit shortlist for approval**.
8. Someone else must approve. Sign in as admin in another browser, open **Approvals** and approve it. Nobody can approve their own request.
9. As the first person, open **Enquiries**. Prepare them, choose **Set deadline and terms**, then **Submit for approval**. The admin approves each one.
10. Choose **Send**. A simulated supplier reply with a quotation file appears within about two minutes.
11. As an admin, add a USD and a EUR rate on **Exchange rates**, unless `db:demo` already did.
12. Open **Quotes & award**. Check each quote against the text it was read from, say whether each line meets the specification, and confirm it.
13. Compare the bids. The best score is selected for each line. To choose another supplier, give a reason. Then choose **Submit award for approval**.
14. Sign in as super admin and approve the award. The RFQ is then completed.

If the admin does steps 7 to 9, another admin or the super admin has to approve. Once sent, a changed deadline or term makes a new version, which needs a new approval.

A reply that cannot be tied to one enquiry waits in **Unplaced replies**.

To see emails become RFQs, sign in as super admin, open **Mailbox settings** on Incoming RFQs, connect Gmail or Microsoft, then choose **Check now**. Each email becomes one RFQ, with its attachments saved and read. A later email with the same RFQ No. is added to the same RFQ and its files wait for you to choose **Extract**.

## Supplier certificates

Open a supplier to edit its approval status, certificates and restrictions (what it cannot supply). To add many certificates, choose **Import certificates** on the Suppliers page. The CSV columns are listed in the dialog.

## Approval rules

A super admin changes them under **Approvals > Rules**. The rules that come with the app are placeholders: admins approve shortlists and enquiries, super admins approve exceptions and awards. With no matching rule, nothing can be approved. Mandatory certificates, the expiry warning period and supplier score weights are in `backend/src/config/businessRules.ts`, also as placeholders.

## How bids are compared

Plain code does all of this. The AI only reads the quote and, on request, puts the finished ranking into words.

- Landed cost is unit price × requested quantity, plus the line's share of freight and taxes, in AED. The share follows the line's value.
- The score is 70 points for the lowest landed cost and 30 for the shortest lead time, less in proportion for the others.
- An offer is not scored when its price, currency or exchange rate is missing, its unit cannot be converted, it was not checked or fails the specification, or the supplier is blocked without an approved exception.

AED, the 70/30 split and the way freight is shared are placeholders in `backend/src/config/businessRules.ts`. The rates from `db:demo` are not real.

## Measuring extraction accuracy

```
npm run accuracy --workspace backend -- "<folder with labels.json>"
```

`samples/rfq/accuracy/README.md` explains the file format. The number means something only with real labelled RFQs and `AI_MODE=live`.

## Use your real Outlook

1. In the Azure portal, open **App registrations**, your app, **Authentication**. Under **Web**, add the redirect address `http://localhost:3001/api/auth/microsoft/callback`.
2. The app needs these delegated Microsoft Graph permissions: `User.Read`, `Mail.Read`, `Mail.Send`, `offline_access`.
3. In `backend/config/.env`, set `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, `MICROSOFT_REDIRECT_URI` (the address above) and `MAIL_MODE=live`. Restart the app.
4. Each user opens **Profile** and chooses **Connect Microsoft**. Simulated connections no longer count.
5. To turn incoming emails into RFQs, a super admin connects the mailbox under **Mailbox settings** on Incoming RFQs.

Approved enquiries are then really emailed when someone chooses **Send**, and replies are read from that person's inbox. The sample suppliers have made-up addresses (`.example`), and the app refuses to send to those. Give a supplier an address you can read to try it. `npm run db:demo` works only with `MAIL_MODE=mock`.

## What is simulated

| Part | In this prototype |
|---|---|
| Reading documents, matching help, reply summaries, field suggestions | A rule-based stand-in. Token counts and costs are estimates. It cannot read scans or images. |
| Microsoft and Gmail | Simulated unless `MAIL_MODE=live`. Simulated mail is kept in the `mock_mail_outbox` table. |

To use real Claude, set `AI_MODE=live` and `ANTHROPIC_API_KEY`. This costs money and has not been tested in this prototype.

## Other commands

| Command | Does |
|---|---|
| `npm run build` | Builds both halves |
| `npm test` | Runs all tests on a temporary database. No setup needed, no email sent, no AI cost |
| `npm run typecheck` | Checks types in both halves |
| `npm run db:migrate` | Applies new database changes (also runs when the backend starts) |
| `npm run db:seed` | Adds missing sample data; keeps what is there |
| `npm run db:demo` | Adds the seven sample RFQs that are missing |

## Status

See `FEATURES.md` for the test result of each feature. To use the app from Claude, see `mcp-server/README.md`.
