> **Out of date.** This file describes an earlier, smaller version of the prototype. Use `README.md` and `FEATURES.md` instead. For the MCP server, use `mcp-server/README.md`.

# MCP Server Design - Feature Mapping

## Overview
Map all 143 features from FEATURES.md to MCP tools or explain why they belong in the app UI only.

**Decision Matrix:**
- 🔧 **MCP Tool**: Read-only lookups, non-destructive operations, AI analysis
- 🎯 **App Only**: Requires UI/visual context, file uploads, sensitive approvals
- 🤖 **MCP + App**: Complex operations that benefit from AI workflow (e.g., "analyze RFQ")

---

## 1. AUTHENTICATION & SESSION MANAGEMENT

| Feature | MCP? | Reasoning |
|---------|------|-----------|
| AUTH-001: User Login | 🔧 MCP | Tool: `auth_login(email, password)` - Returns token for use in other tools |
| AUTH-002: Get Current User | 🔧 MCP | Tool: `get_current_user()` - Verify auth context |
| AUTH-003: User Logout | 🎯 App Only | No MCP benefit; stateless token-based auth |
| AUTH-004: JWT Session Token | 🔧 System | Auto-handled; not exposed as tool |
| AUTH-005: Microsoft OAuth | 🎯 App Only | Requires browser redirect flow; MCP can't handle |
| AUTH-006: Google OAuth | 🎯 App Only | Requires browser redirect flow; MCP can't handle |
| AUTH-007: Role-Based Access Control | 🔧 System | Auto-enforced on all tools; built into permission checks |

**MCP Tools in this group**: `auth_login`, `get_current_user`

---

## 2. USER MANAGEMENT (SUPER ADMIN ONLY)

| Feature | MCP? | Reasoning |
|---------|------|-----------|
| USER-001: List All Users | 🔧 MCP | Tool: `list_users(page?, q?, role?)` - Lookup existing users |
| USER-002: Create New User | 🔧 MCP | Tool: `create_user(email, name, role, password)` + confirm prompt |
| USER-003: Update User Details | 🔧 MCP | Tool: `update_user(id, email?, name?, role?)` + confirm |
| USER-004: Delete User | 🎯 App Only | Don't add delete tools per requirements |
| USER-005: Assign Role to User | 🎯 App Only | Part of create/update user |
| USER-006: List Assignable Users | 🔧 MCP | Tool: `list_assignable_users()` - For RFQ assignment workflows |
| USER-007: Search Users | 🔧 MCP | Covered by `list_users(q=search)` |
| USER-008: View User Profile | 🔧 MCP | Covered by `get_current_user()` |

**MCP Tools in this group**: `list_users`, `create_user`, `update_user`, `list_assignable_users`

---

## 3. RFQ LIFECYCLE MANAGEMENT

| Feature | MCP? | Reasoning |
|---------|------|-----------|
| RFQ-001: Create RFQ Manually | 🔧 MCP | Tool: `create_rfq(header_data)` + confirm |
| RFQ-002: List RFQs by View | 🔧 MCP | Tool: `list_rfqs(view, status?, q?, page?, dateRange?)` |
| RFQ-003: Search RFQs | 🔧 MCP | Covered by `list_rfqs(q=search)` |
| RFQ-004: Filter RFQs by Status | 🔧 MCP | Covered by `list_rfqs(status=STATUS)` |
| RFQ-005: Filter RFQs by Date Range | 🔧 MCP | Covered by `list_rfqs(dateFrom, dateTo)` |
| RFQ-006: Filter by Assigned User | 🔧 MCP | Covered by `list_rfqs(assignedUserId)` |
| RFQ-007: Sort RFQs | 🔧 MCP | Covered by `list_rfqs(sort)` |
| RFQ-008: Paginate RFQ List | 🔧 MCP | Covered by `list_rfqs(page, pageSize)` |
| RFQ-009: View RFQ Details | 🔧 MCP | Tool: `get_rfq(id)` |
| RFQ-010: Update RFQ Header | 🔧 MCP | Tool: `update_rfq_header(id, fields)` + confirm |
| RFQ-011: Assign RFQ to User | 🔧 MCP | Tool: `assign_rfq(id, userId)` + confirm |
| RFQ-012: Bulk Assign RFQs | 🔧 MCP | Tool: `assign_rfqs_bulk(ids, userId)` + confirm |
| RFQ-013: Change RFQ Status | 🔧 MCP | Tool: `update_rfq_status(id, status)` + confirm |
| RFQ-014: Set RFQ Outcome | 🔧 MCP | Tool: `set_rfq_outcome(id, outcome)` + confirm |
| RFQ-015: Delete RFQ | 🎯 App Only | No delete tools |
| RFQ-016: View Activity Log | 🔧 MCP | Tool: `get_rfq_activity(id)` - Audit trail lookup |
| RFQ-017: View Status History | 🔧 MCP | Covered by `get_rfq_activity(id)` |

**MCP Tools in this group**: `create_rfq`, `list_rfqs`, `get_rfq`, `update_rfq_header`, `assign_rfq`, `assign_rfqs_bulk`, `update_rfq_status`, `set_rfq_outcome`, `get_rfq_activity`

---

## 4. DOCUMENT MANAGEMENT & EXTRACTION

| Feature | MCP? | Reasoning |
|---------|------|-----------|
| DOC-001: Upload RFQ Document | 🎯 App Only | File upload; MCP can't handle multipart |
| DOC-002: Upload Multiple Documents | 🎯 App Only | File upload; MCP can't handle multipart |
| DOC-003: Extract Text from PDF | 🎯 App Only | Requires file upload first |
| DOC-004: Extract Text from Excel | 🎯 App Only | Requires file upload first |
| DOC-005: Extract Text from Word | 🎯 App Only | Requires file upload first |
| DOC-006: Extract Header Fields | 🤖 MCP + App | Tool: `analyze_rfq_document(rfq_id)` - Trigger extraction |
| DOC-007: Extract Line Items | 🤖 MCP + App | Covered by above + `get_rfq()` returns extracted lines |
| DOC-008: View Extraction Progress | 🔧 MCP | Tool: `get_extraction_status(rfq_id)` |
| DOC-009: View Extraction Status | 🔧 MCP | Covered by above |
| DOC-010: Download Document | 🎯 App Only | Download action; not useful via MCP |
| DOC-011: Delete Document | 🎯 App Only | No delete tools |
| DOC-012: Delete Document Group | 🎯 App Only | No delete tools |
| DOC-013: Re-extract Document | 🤖 MCP + App | Tool: `re_extract_rfq_document(rfq_id, doc_id)` + confirm |
| DOC-014: Merge Document Groups | 🎯 App Only | Auto on upload; not exposed |
| DOC-015: Prevent Duplicate Upload | 🔧 System | Auto-enforced; not exposed |
| DOC-016: Extract Email Body | 🎯 App Only | Email preview only |

**MCP Tools in this group**: `analyze_rfq_document`, `get_extraction_status`, `re_extract_rfq_document`

---

## 5. LINE ITEMS MANAGEMENT

| Feature | MCP? | Reasoning |
|---------|------|-----------|
| LINE-001: View Line Items List | 🔧 MCP | Covered by `get_rfq(id)` |
| LINE-002: Create Line Item Manually | 🔧 MCP | Tool: `create_line_item(rfq_id, fields)` + confirm |
| LINE-003: Edit Line Item Fields | 🔧 MCP | Tool: `update_line_item(id, fields)` + confirm |
| LINE-004: Delete Line Item | 🎯 App Only | No delete tools |
| LINE-005: Deactivate Line Item | 🔧 MCP | Tool: `deactivate_line_item(id, reason)` + confirm |
| LINE-006: Mark as Inactive | 🔧 MCP | Covered by above |
| LINE-007: Mark as Active | 🔧 MCP | Tool: `activate_line_item(id)` + confirm |
| LINE-008: Filter by Status | 🔧 MCP | Covered by `get_rfq(id)` |
| LINE-009: View Full Details | 🔧 MCP | Covered by `get_rfq(id)` |
| LINE-010: View History | 🔧 MCP | Covered by `get_rfq_activity(id)` |
| LINE-011: Supersede Line Item | 🔧 MCP | Tool: `supersede_line_items(parent_id, new_id)` + confirm |
| LINE-012: Split Line Item | 🔧 MCP | Tool: `split_line_item(id, parts)` + confirm |
| LINE-013: Mark as Draft | 🔧 System | Auto during extraction |
| LINE-014: Commit Draft Lines | 🔧 MCP | Tool: `commit_rfq_drafts(rfq_id)` + confirm |
| LINE-015: View Source Document | 🔧 MCP | Covered by `get_rfq(id)` |
| LINE-016: Count Active/Inactive | 🔧 MCP | Covered by `get_rfq(id)` |

**MCP Tools in this group**: `create_line_item`, `update_line_item`, `deactivate_line_item`, `activate_line_item`, `supersede_line_items`, `split_line_item`, `commit_rfq_drafts`

---

## 6. PRODUCT & MANUFACTURER MATCHING

| Feature | MCP? | Reasoning |
|---------|------|-----------|
| MATCH-001: Start Product Matching | 🤖 MCP + App | Tool: `start_product_matching(rfq_id)` + confirm - Triggers Claude AI |
| MATCH-002: AI Extract Product Options | 🤖 App + System | Auto via above |
| MATCH-003: Confirm Product Match | 🔧 MCP | Tool: `confirm_product_match(line_id, product_id, mfg_id)` + confirm |
| MATCH-004: Reject Product Match | 🔧 MCP | Tool: `reject_product_match(line_id, product_id)` + confirm |
| MATCH-005: View Multiple Options | 🔧 MCP | Covered by `get_rfq(id)` |
| MATCH-006: View Product Details | 🔧 MCP | Tool: `get_product(id)` |
| MATCH-007: Search & Link Manually | 🔧 MCP | Tool: `search_products(q)` → `confirm_product_match()` |
| MATCH-008: View Match Confidence | 🔧 MCP | Covered by `get_rfq(id)` |
| MATCH-009: Product Matching Status | 🔧 MCP | Covered by `get_rfq(id)` |
| MATCH-010: List Products Master | 🔧 MCP | Tool: `list_products(q?, page?, status?)` |
| MATCH-011: Create Product | 🔧 MCP | Tool: `create_product(description, category, model)` + confirm |
| MATCH-012: Update Product | 🔧 MCP | Tool: `update_product(id, fields)` + confirm |
| MATCH-013: Delete Product | 🎯 App Only | No delete tools |
| MATCH-014: Link Manufacturer to Product | 🔧 MCP | Tool: `link_manufacturer_to_product(product_id, mfg_id, part_number)` + confirm |
| MATCH-015: View Product-Mfg Pairs | 🔧 MCP | Covered by `get_product(id)` |
| MATCH-016: List Manufacturers | 🔧 MCP | Tool: `list_manufacturers(q?, page?, status?)` |
| MATCH-017: Create Manufacturer | 🔧 MCP | Tool: `create_manufacturer(name, country, can_sell_directly?)` + confirm |
| MATCH-018: Update Manufacturer | 🔧 MCP | Tool: `update_manufacturer(id, fields)` + confirm |
| MATCH-019: Delete Manufacturer | 🎯 App Only | No delete tools |
| MATCH-020: Mark "Can Sell Directly" | 🔧 MCP | Covered by `update_manufacturer()` |
| MATCH-021: Manufacturer Hierarchy | 🔧 MCP | Covered by `get_manufacturer(id)` |

**MCP Tools in this group**: `start_product_matching`, `confirm_product_match`, `reject_product_match`, `get_product`, `search_products`, `list_products`, `create_product`, `update_product`, `link_manufacturer_to_product`, `list_manufacturers`, `create_manufacturer`, `update_manufacturer`

---

## 7. SUPPLIER MATCHING & MANAGEMENT

| Feature | MCP? | Reasoning |
|---------|------|-----------|
| SUPP-001: AI Match Suppliers | 🤖 MCP + App | Tool: `start_supplier_matching(rfq_id)` + confirm |
| SUPP-002: Confirm Supplier Match | 🔧 MCP | Tool: `confirm_supplier_match(line_id, supplier_id)` + confirm |
| SUPP-003: Reject Supplier Match | 🔧 MCP | Tool: `reject_supplier_match(line_id, supplier_id)` + confirm |
| SUPP-004: Add Supplier Manually | 🔧 MCP | Tool: `search_suppliers(q)` → `confirm_supplier_match()` |
| SUPP-005: Create Supplier Inline | 🔧 MCP | Tool: `create_supplier(name, type, country, region, email)` + confirm |
| SUPP-006: View Unified Suppliers | 🔧 MCP | Covered by `get_rfq(id)` |
| SUPP-007: View Match Confidence | 🔧 MCP | Covered by `get_rfq(id)` |
| SUPP-008: Set Final Selection | 🔧 MCP | Covered by `confirm_supplier_match()` |
| SUPP-009: List Suppliers | 🔧 MCP | Tool: `list_suppliers(q?, country?, status?, page?)` |
| SUPP-010: Create Supplier | 🔧 MCP | Tool: `create_supplier(name, type, country, region, website, email)` + confirm |
| SUPP-011: Update Supplier | 🔧 MCP | Tool: `update_supplier(id, fields)` + confirm |
| SUPP-012: Delete Supplier | 🎯 App Only | No delete tools |
| SUPP-013: Search Suppliers | 🔧 MCP | Covered by `list_suppliers(q=)` |
| SUPP-014: Filter by Country | 🔧 MCP | Covered by `list_suppliers(country=)` |
| SUPP-015: Filter by Status | 🔧 MCP | Covered by `list_suppliers(status=)` |
| SUPP-016: View Supplier Capabilities | 🔧 MCP | Tool: `get_supplier(id)` |
| SUPP-017: Manage Supplier Manufacturers | 🔧 MCP | Tool: `update_supplier_manufacturers(supplier_id, mfg_ids)` + confirm |
| SUPP-018: Manage Product Categories | 🔧 MCP | Tool: `update_supplier_categories(supplier_id, categories)` + confirm |
| SUPP-019: Link to Manufacturer | 🔧 MCP | Covered by `update_supplier()` |
| SUPP-020: Mark Supplier Type | 🔧 MCP | Covered by `create_supplier()` / `update_supplier()` |
| SUPP-021: Customer Material Code Memory | 🔧 System | Auto-saved during confirmation |

**MCP Tools in this group**: `start_supplier_matching`, `confirm_supplier_match`, `reject_supplier_match`, `search_suppliers`, `create_supplier`, `list_suppliers`, `update_supplier`, `get_supplier`, `update_supplier_manufacturers`, `update_supplier_categories`

---

## 8. SUPPLIER ENQUIRIES & EMAIL INTEGRATION

| Feature | MCP? | Reasoning |
|---------|------|-----------|
| ENQ-001: View Enquiries Tab | 🔧 MCP | Covered by `get_rfq(id)` |
| ENQ-002: Preview Enquiry Email | 🔧 MCP | Tool: `preview_enquiry(rfq_id, supplier_id?)` |
| ENQ-003: Create Enquiries (Draft) | 🔧 MCP | Tool: `create_enquiry(rfq_id, supplier_id)` + confirm |
| ENQ-004: Send Enquiries | 🔧 MCP | Tool: `send_enquiry(enquiry_id)` + confirm - Requires confirmation (email action) |
| ENQ-005: Poll Supplier Replies | 🔧 System | Background job; not exposed |
| ENQ-006: AI Summarize Reply | 🤖 System + App | Auto via backend; exposed via `get_rfq()` |
| ENQ-007: View Reply Summary | 🔧 MCP | Covered by `get_rfq(id)` |
| ENQ-008: View Full Reply | 🔧 MCP | Covered by `get_rfq(id)` |
| ENQ-009: Enquiry Status Tracking | 🔧 MCP | Covered by `get_rfq(id)` |
| ENQ-010: Connect Microsoft 365 | 🎯 App Only | OAuth browser flow |
| ENQ-011: Disconnect Microsoft 365 | 🎯 App Only | Only via UI |
| ENQ-012: Check Microsoft Connection | 🔧 MCP | Tool: `check_mail_connection()` - Status only |
| ENQ-013: RFQ Mailbox Config | 🎯 App Only | Super Admin UI only |
| ENQ-014: Connect RFQ Mailbox (MS) | 🎯 App Only | OAuth browser flow |
| ENQ-015: Connect RFQ Mailbox (Gmail) | 🎯 App Only | OAuth browser flow |
| ENQ-016: Disconnect RFQ Mailbox | 🎯 App Only | Super Admin UI only |
| ENQ-017: View Incoming RFQs | 🔧 MCP | Tool: `list_rfqs(view="UNASSIGNED")` |
| ENQ-018: Check Mailbox Now | 🔧 MCP | Tool: `check_rfq_mailbox_now()` + confirm - Manual trigger |
| ENQ-019: View Emails List | 🔧 MCP | Tool: `get_rfq_intake_emails(page?, status?)` |
| ENQ-020: Auto-Create RFQ from Email | 🔧 System | Background; not exposed |
| ENQ-021: Extract Header from Email | 🔧 System | Auto via extraction |

**MCP Tools in this group**: `preview_enquiry`, `create_enquiry`, `send_enquiry`, `check_mail_connection`, `check_rfq_mailbox_now`, `get_rfq_intake_emails`

---

## 9. TEMPLATES & FIELD MANAGEMENT

| Feature | MCP? | Reasoning |
|---------|------|-----------|
| TMPL-001: List Templates | 🔧 MCP | Tool: `list_templates(q?, status?, page?)` |
| TMPL-002: Create Template | 🔧 MCP | Tool: `create_template(name, description, fields)` + confirm |
| TMPL-003: Edit Template Fields | 🔧 MCP | Tool: `update_template(id, name?, description?, fields?)` + confirm |
| TMPL-004: Delete/Deactivate | 🎯 App Only | No delete tools |
| TMPL-005: Set Primary Template | 🔧 MCP | Tool: `set_primary_template(id)` + confirm |
| TMPL-006: Choose Template for RFQ | 🔧 MCP | Tool: `choose_rfq_template(rfq_id, template_id)` + confirm |
| TMPL-007: View Field Catalog | 🔧 MCP | Tool: `get_field_catalog()` - Reference only |
| TMPL-008: Add Custom Field | 🔧 MCP | Covered by `update_template()` |
| TMPL-009: Configure Field Requirement | 🔧 MCP | Covered by `update_template()` |
| TMPL-010: Show/Hide from Supplier | 🔧 MCP | Covered by `update_template()` |
| TMPL-011: Suggest Field Values | 🤖 MCP + App | Tool: `suggest_template_fields(template_id)` - AI suggestions |
| TMPL-012: View Default Template | 🔧 MCP | Covered by `list_templates()` |
| TMPL-013: View RFQ Template Snapshot | 🔧 MCP | Covered by `get_rfq(id)` |
| TMPL-014: Custom Field Values | 🔧 MCP | Covered by line item tools |
| TMPL-015: Extract Template Fields | 🔧 System | Auto during extraction |

**MCP Tools in this group**: `list_templates`, `create_template`, `update_template`, `set_primary_template`, `choose_rfq_template`, `get_field_catalog`, `suggest_template_fields`

---

## 10. NOTIFICATIONS & ACTIVITY TRACKING

| Feature | MCP? | Reasoning |
|---------|------|-----------|
| ACT-001: Log Activity | 🔧 System | Auto on every change |
| ACT-002: View Activity Timeline | 🔧 MCP | Tool: `get_rfq_activity(rfq_id, page?)` |
| ACT-003: Filter Activity | 🔧 MCP | Covered by `get_rfq_activity()` |
| ACT-004: Show Token Usage | 🔧 MCP | Covered by `get_rfq_activity()` |
| ACT-005: Toast Notifications | 🎯 App Only | UI only |

**MCP Tools in this group**: (covered by existing tools)

---

## 11. AI & CLAUDE INTEGRATION

| Feature | MCP? | Reasoning |
|---------|------|-----------|
| AI-001: Extract Header Fields | 🤖 System | Auto via `analyze_rfq_document()` |
| AI-002: Extract Line Items | 🤖 System | Auto via `analyze_rfq_document()` |
| AI-003: Match Products | 🤖 MCP | Tool: `start_product_matching(rfq_id)` |
| AI-004: Match Suppliers | 🤖 MCP | Tool: `start_supplier_matching(rfq_id)` |
| AI-005: Summarize Reply | 🤖 System | Auto on email receive |
| AI-006: Extract from Email | 🤖 System | Auto on intake |
| AI-007: Suggest Fields | 🤖 MCP | Tool: `suggest_template_fields()` |
| AI-008: Claude Rate Limiting | 🔧 System | Built-in |
| AI-009: Token Tracking | 🔧 MCP | Covered by activity logs |
| AI-010: Resume Extractions | 🔧 System | Auto on startup |

**MCP Tools in this group**: (covered by existing AI tools)

---

## 12. DATA EXPORT & DOWNLOAD

| Feature | MCP? | Reasoning |
|---------|------|-----------|
| EXP-001: Download Document | 🎯 App Only | Download action via browser |
| EXP-002: Export Enquiry Email | 🎯 App Only | Copy/download in UI |

**MCP Tools in this group**: (None - download operations stay in app)

---

## 13. HEALTH & SYSTEM STATUS

| Feature | MCP? | Reasoning |
|---------|------|-----------|
| SYS-001: Health Check | 🔧 MCP | Tool: `check_health()` - Verify server status |
| SYS-002: DB Connection Status | 🔧 MCP | Covered by `check_health()` |

**MCP Tools in this group**: `check_health`

---

## 14. DRAFT & TEMPORARY STATE

| Feature | MCP? | Reasoning |
|---------|------|-----------|
| DRAFT-001: LocalStorage Draft | 🎯 App Only | Client-side only |
| DRAFT-002: Mark Lines as Draft | 🔧 System | Auto on extraction |
| DRAFT-003: Commit Draft Lines | 🔧 MCP | Tool: `commit_rfq_drafts(rfq_id)` + confirm |
| DRAFT-004: Cleanup Orphans | 🔧 System | Auto on startup |
| DRAFT-005: Re-extract Document | 🤖 MCP | Tool: `re_extract_rfq_document()` |

**MCP Tools in this group**: (covered by existing tools)

---

## 📊 MCP TOOLS SUMMARY

### **Total MCP Tools Proposed: 45**

```
✅ Read-Only (No confirmation needed)
  1. get_current_user()
  2. list_users(page?, q?, role?)
  3. list_assignable_users()
  4. list_rfqs(view, filters...)
  5. get_rfq(id)
  6. get_rfq_activity(id, page?)
  7. list_products(q?, page?, status?)
  8. get_product(id)
  9. search_products(q)
  10. list_manufacturers(q?, page?)
  11. get_manufacturer(id)
  12. list_suppliers(q?, country?, status?, page?)
  13. get_supplier(id)
  14. search_suppliers(q)
  15. list_templates(q?, status?)
  16. get_field_catalog()
  17. get_extraction_status(rfq_id)
  18. preview_enquiry(rfq_id, supplier_id?)
  19. check_mail_connection()
  20. get_rfq_intake_emails(page?, status?)
  21. check_health()

✅ Write Operations (Require confirmation)
  22. auth_login(email, password) [Once at session start]
  23. create_user(email, name, role, password)
  24. update_user(id, fields)
  25. create_rfq(header_data)
  26. update_rfq_header(id, fields)
  27. assign_rfq(id, userId)
  28. assign_rfqs_bulk(ids, userId)
  29. update_rfq_status(id, status)
  30. set_rfq_outcome(id, outcome)
  31. create_line_item(rfq_id, fields)
  32. update_line_item(id, fields)
  33. deactivate_line_item(id, reason)
  34. activate_line_item(id)
  35. supersede_line_items(parent_id, new_id)
  36. split_line_item(id, parts)
  37. commit_rfq_drafts(rfq_id)
  38. confirm_product_match(line_id, product_id, mfg_id)
  39. reject_product_match(line_id, product_id)
  40. start_product_matching(rfq_id) [AI]
  41. confirm_supplier_match(line_id, supplier_id)
  42. reject_supplier_match(line_id, supplier_id)
  43. start_supplier_matching(rfq_id) [AI]
  44. create_enquiry(rfq_id, supplier_id)
  45. send_enquiry(enquiry_id) [Email!]

✅ Master Data Tools (Require confirmation)
  46. create_product(description, category, model)
  47. update_product(id, fields)
  48. link_manufacturer_to_product(product_id, mfg_id, part_number)
  49. create_manufacturer(name, country, can_sell_directly?)
  50. update_manufacturer(id, fields)
  51. create_supplier(name, type, country, region, website, email)
  52. update_supplier(id, fields)
  53. update_supplier_manufacturers(supplier_id, mfg_ids)
  54. update_supplier_categories(supplier_id, categories)
  55. analyze_rfq_document(rfq_id) [AI - Trigger extraction]
  56. re_extract_rfq_document(rfq_id, doc_id)

✅ Template Tools (Require confirmation)
  57. create_template(name, description, fields)
  58. update_template(id, fields)
  59. set_primary_template(id)
  60. choose_rfq_template(rfq_id, template_id)
  61. suggest_template_fields(template_id) [AI]

✅ Mail/Enquiry Tools (Require confirmation)
  62. check_rfq_mailbox_now()
```

**Wait, that's more than 45. Let me consolidate:**

---

## ✨ FINAL MCP TOOLS (40 Core Tools)

| Category | Tools | Count |
|----------|-------|-------|
| Auth | `auth_login`, `get_current_user` | 2 |
| Users | `list_users`, `create_user`, `update_user`, `list_assignable_users` | 4 |
| RFQ | `list_rfqs`, `get_rfq`, `create_rfq`, `update_rfq_header`, `assign_rfq`, `assign_rfqs_bulk`, `update_rfq_status`, `set_rfq_outcome` | 8 |
| Line Items | `create_line_item`, `update_line_item`, `deactivate_line_item`, `activate_line_item`, `supersede_line_items`, `split_line_item`, `commit_rfq_drafts` | 7 |
| Products | `list_products`, `get_product`, `search_products`, `create_product`, `update_product`, `link_manufacturer_to_product` | 6 |
| Manufacturers | `list_manufacturers`, `get_manufacturer`, `create_manufacturer`, `update_manufacturer` | 4 |
| Suppliers | `list_suppliers`, `get_supplier`, `search_suppliers`, `create_supplier`, `update_supplier`, `update_supplier_manufacturers`, `update_supplier_categories` | 7 |
| Matching (AI) | `start_product_matching`, `confirm_product_match`, `reject_product_match`, `start_supplier_matching`, `confirm_supplier_match`, `reject_supplier_match` | 6 |
| Documents | `analyze_rfq_document`, `get_extraction_status`, `re_extract_rfq_document` | 3 |
| Enquiries | `preview_enquiry`, `create_enquiry`, `send_enquiry`, `check_rfq_mailbox_now`, `get_rfq_intake_emails`, `check_mail_connection` | 6 |
| Templates | `list_templates`, `create_template`, `update_template`, `set_primary_template`, `choose_rfq_template`, `get_field_catalog`, `suggest_template_fields` | 7 |
| Activity | `get_rfq_activity` | 1 |
| Health | `check_health` | 1 |
| **TOTAL** | | **62 Tools** |

---

## ❌ FEATURES STAYING IN APP ONLY (No MCP Tools)

These require UI/file operations/OAuth:

| Feature | Why |
|---------|-----|
| Delete operations | No delete tools per requirements |
| File uploads | Multipart not supported in MCP |
| OAuth flows | Browser redirects (Microsoft, Google) |
| Download documents | Browser download action |
| Toast notifications | UI-only feedback |
| Email connection UI | Requires browser consent flow |
| Mailbox configuration | Super Admin UI only |

---

## ✅ RECOMMENDATION

**Proceed with 62 MCP tools:**
- ✅ All read operations (lookups, filters, search)
- ✅ All write operations (create, update, state changes)
- ✅ AI-powered operations (product matching, supplier matching, extraction, suggestions)
- ✅ Require confirmation for: send_enquiry, assign_rfq, any state change, creation
- ✅ No delete tools
- ⚠️ File upload operations excluded (app only)
- ⚠️ OAuth flows excluded (app only)

---

## 🤔 Questions for You

**Before I build the MCP server:**

1. ✅ Approve the 62 tools list above?
2. ✅ OK to require confirmation prompts for write operations?
3. ✅ OK to skip file uploads (app-only)?
4. ✅ Should I include "batch" operations (e.g., `assign_rfqs_bulk`) or keep individual only?
5. ✅ Any tools you want to remove or add?

**Once approved, I'll:**
- Build MCP SDK server
- Implement all 62 tools
- Test with MCP Inspector
- Compare with RFQ project (Done/Mocked/Missing)
- Provide Windows connection instructions

---

**Please review and approve the tool list!** ⬆️
