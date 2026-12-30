# RFQ Automation - Complete Feature Audit

## Status key (27 Dec 2026)

- **Done**: tested in a real browser, with the result checked in the database.
- **Done (API test only)**: tested through the API and database, not clicked on screen.
- **Mocked, tested**: works, but the AI or email service behind it is simulated.
- **Built, not tested**: copied from the RFQ project, not checked here.
- **Not in RFQ project**: this list named it, but the real app has no such feature, so it was not built.

## 1. AUTHENTICATION & SESSION MANAGEMENT

| ID | Feature | User Role | Screen | API Endpoint | Tables | RFQ Source Files | Works in RFQ? | Status |
|---|---|---|---|---|---|---|---|---|
| AUTH-001 | User Login | Public | /login | POST /api/auth/login | auth_users | FE: LoginPage.tsx, authService.ts; BE: authController.ts, authService.ts | Yes | Done |
| AUTH-002 | Get Current User | Authenticated | App context | GET /api/auth/me | auth_users | BE: authController.ts | Yes | Done |
| AUTH-003 | User Logout | Authenticated | Sidebar/Profile | POST /api/auth/logout | auth_users | BE: authController.ts | Yes | Done |
| AUTH-004 | JWT Session Token | Authenticated | App context | N/A (Bearer token) | auth_users | FE: session.ts, useAuth.ts; BE: jwt.ts, auth.middleware.ts | Yes | Done |
| AUTH-005 | Microsoft OAuth Login | Authenticated | Profile page | GET /api/auth/microsoft/callback | user_microsoft_accounts | BE: microsoftOAuth.ts, mailController.ts | Yes | Mocked, tested |
| AUTH-006 | Google OAuth Login | Authenticated | Profile page (future) | GET /api/auth/google/callback | (not yet stored) | BE: gmailApi.ts | Partial | Mocked, tested |
| AUTH-007 | Role-Based Access Control | Authenticated | Routes/Navigation | N/A (middleware) | auth_users, roles | FE: RoleGuard.tsx, AuthGuard.tsx; BE: auth.middleware.ts | Yes | Done |

---

## 2. USER MANAGEMENT (SUPER ADMIN ONLY)

| ID | Feature | User Role | Screen | API Endpoint | Tables | RFQ Source Files | Works in RFQ? | Status |
|---|---|---|---|---|---|---|---|---|
| USER-001 | List All Users | Super Admin | /masters/users | GET /api/users (?q, page, pageSize) | auth_users | FE: UserPages.tsx, usersService.ts; BE: usersController.ts, usersDb.ts | Yes | Done |
| USER-002 | Create New User | Super Admin | /masters/users/new | POST /api/users | auth_users | FE: UserPages.tsx; BE: usersController.ts, usersService.ts | Yes | Done |
| USER-003 | Update User Details | Super Admin | /masters/users/:id | PATCH /api/users/:id | auth_users | FE: UserPages.tsx; BE: usersController.ts, usersService.ts | Yes | Done |
| USER-004 | Delete User | Super Admin | /masters/users/:id | DELETE /api/users/:id | auth_users | FE: UserPages.tsx; BE: usersController.ts | Yes | Done |
| USER-005 | Assign Role to User | Super Admin | /masters/users/new or :id | POST/PATCH /api/users | auth_users, roles | FE: UserPages.tsx; BE: usersController.ts | Yes | Done |
| USER-006 | List Assignable Users (for RFQ) | Admin, Super Admin | RFQ Detail > Assign | GET /api/users/assignable | auth_users | BE: usersController.ts | Yes | Done (API test only) |
| USER-007 | Search Users | Super Admin | /masters/users | GET /api/users?q= | auth_users | FE: UserPages.tsx; BE: usersController.ts | Yes | Done |
| USER-008 | View User Profile | Authenticated | /profile | UI only (uses GET /api/auth/me) | auth_users | FE: ProfilePage.tsx | Yes | Done |

---

## 3. RFQ LIFECYCLE MANAGEMENT

| ID | Feature | User Role | Screen | API Endpoint | Tables | RFQ Source Files | Works in RFQ? | Status |
|---|---|---|---|---|---|---|---|---|
| RFQ-001 | Create RFQ Manually | Admin, Super Admin | /rfqs/new | POST /api/rfqs | rfqs | FE: RfqCreatePage.tsx; BE: rfqController.ts, rfqService.ts | Yes | Done |
| RFQ-002 | List RFQs by View (Mine/Unassigned/History) | User/Admin | /rfqs/mine, /rfqs/unassigned, /rfqs/history | GET /api/rfqs?view=MINE/HISTORY | rfqs, auth_users | FE: RfqQueuePage.tsx, rfqService.ts; BE: rfqController.ts, rfqDb.ts | Yes | Done |
| RFQ-003 | Search RFQs | Authenticated | RFQ Queue | GET /api/rfqs?q= | rfqs | FE: RfqQueuePage.tsx; BE: rfqController.ts | Yes | Done |
| RFQ-004 | Filter RFQs by Status | Authenticated | RFQ Queue | GET /api/rfqs?status= | rfqs | FE: RfqQueuePage.tsx; BE: rfqController.ts | Yes | Done |
| RFQ-005 | Filter RFQs by Date Range | Authenticated | RFQ Queue | GET /api/rfqs?dateFrom=&dateTo= | rfqs | FE: RfqQueuePage.tsx; BE: rfqController.ts | Yes | Done (API test only) |
| RFQ-006 | Filter RFQs by Assigned User | Authenticated | RFQ Queue | GET /api/rfqs?assignedUserId= | rfqs | FE: RfqQueuePage.tsx; BE: rfqController.ts | Yes | Done |
| RFQ-007 | Sort RFQs by Various Fields | Authenticated | RFQ Queue | GET /api/rfqs?sort= | rfqs | FE: RfqQueuePage.tsx; BE: rfqController.ts | Yes | Done (API test only) |
| RFQ-008 | Paginate RFQ List | Authenticated | RFQ Queue | GET /api/rfqs?page=&pageSize= | rfqs | FE: RfqQueuePage.tsx, usePagedList.ts; BE: paging.ts | Yes | Done (API test only) |
| RFQ-009 | View RFQ Details | Authenticated | /rfqs/:id | GET /api/rfqs/:id | rfqs, rfq_line_items, rfq_documents, etc. | FE: RfqDetailPage.tsx, rfqService.ts; BE: rfqController.ts, rfqDb.ts | Yes | Done |
| RFQ-010 | Update RFQ Header Fields | Admin, Super Admin | RFQ Detail > Details Tab | PATCH /api/rfqs/:id | rfqs | FE: RfqDetailPage.tsx, RfqDetailsTab.tsx; BE: rfqController.ts, rfqService.ts | Yes | Done |
| RFQ-011 | Assign RFQ to User | Admin, Super Admin | RFQ Detail or Queue bulk | POST /api/rfqs/assign or POST /api/rfqs/assign-multiple | rfqs, rfq_activity_logs | FE: RfqDetailPage.tsx, RfqQueuePage.tsx; BE: rfqController.ts | Yes | Done |
| RFQ-012 | Bulk Assign Multiple RFQs | Admin, Super Admin | RFQ Queue (checkboxes) | POST /api/rfqs/assign-multiple | rfqs, rfq_activity_logs | FE: RfqQueuePage.tsx; BE: rfqController.ts | Yes | Done |
| RFQ-013 | Change RFQ Status | Admin, Super Admin | RFQ Detail (status dropdown) | PATCH /api/rfqs/:id/status | rfqs, rfq_status_events, rfq_activity_logs | FE: RfqDetailPage.tsx; BE: rfqController.ts, rfqService.ts | Yes | Not in RFQ project (status changes only through the workflow) |
| RFQ-014 | Set RFQ Outcome (Complete/Close) | Admin, Super Admin | RFQ Detail (action buttons) | POST /api/rfqs/:id/outcome | rfqs, rfq_activity_logs | FE: RfqDetailPage.tsx; BE: rfqController.ts | Yes | Done |
| RFQ-015 | Delete RFQ | Admin, Super Admin | RFQ Detail (action menu) | DELETE /api/rfqs/:id | rfqs (cascade delete) | FE: RfqDetailPage.tsx; BE: rfqController.ts, rfqService.ts | Yes | Done (API test only) |
| RFQ-016 | View RFQ Activity Log | Authenticated | RFQ Detail > Activity Drawer | UI reads from loaded RFQ | rfq_activity_logs | FE: RfqActivityDrawer.tsx, RfqDetailPage.tsx | Yes | Done |
| RFQ-017 | View RFQ Status History | Authenticated | RFQ Detail (embedded in Activities) | UI from rfq_activity_logs | rfq_status_events, rfq_activity_logs | FE: RfqHistoryList.tsx, RfqHistoryExpand.tsx | Yes | Done (API test only) |

---

## 4. DOCUMENT MANAGEMENT & EXTRACTION

| ID | Feature | User Role | Screen | API Endpoint | Tables | RFQ Source Files | Works in RFQ? | Status |
|---|---|---|---|---|---|---|---|---|
| DOC-001 | Upload RFQ Document (PDF/Excel/Word) | Admin, Super Admin | RFQ Detail > Documents Tab | POST /api/rfqs/:id/documents (multipart) | rfq_documents | FE: RfqDocumentsTab.tsx; BE: rfqDocumentUpload.ts, rfqController.ts | Yes | Done |
| DOC-002 | Upload Multiple Documents (Group) | Admin, Super Admin | RFQ Detail > Documents Tab | POST /api/rfqs/:id/document-group (multipart) | rfq_documents (group_id, group_name) | FE: RfqDocumentsTab.tsx; BE: rfqDocumentUpload.ts, rfqController.ts | Yes | Done |
| DOC-003 | Extract Text from PDF | Admin, Super Admin (async) | RFQ Detail > Documents Tab | POST /api/rfqs/:id/documents (triggers extraction) | rfq_documents, rfq_line_items (created) | FE: RfqDocumentsTab.tsx; BE: documentText.ts, lineItemExtraction.ts (Claude) | Yes | Done |
| DOC-004 | Extract Text from Excel | Admin, Super Admin (async) | RFQ Detail > Documents Tab | POST /api/rfqs/:id/documents (triggers extraction) | rfq_documents, rfq_line_items (created) | FE: RfqDocumentsTab.tsx; BE: documentText.ts (using xlsx library) | Yes | Done |
| DOC-005 | Extract Text from Word | Admin, Super Admin (async) | RFQ Detail > Documents Tab | POST /api/rfqs/:id/documents (triggers extraction) | rfq_documents, rfq_line_items (created) | FE: RfqDocumentsTab.tsx; BE: documentText.ts (using word-extractor) | Yes | Done |
| DOC-006 | Extract RFQ Header Fields from Document | Admin, Super Admin (async) | RFQ Detail > Documents Tab | Automatic when document extracted | rfqs (header_fields), rfq_activity_logs | BE: headerExtraction.ts (Claude) | Yes | Mocked, tested |
| DOC-007 | Extract Line Items from Document | Admin, Super Admin (async) | RFQ Detail > Documents Tab | Automatic when document extracted | rfq_line_items, rfq_activity_logs | BE: lineItemExtraction.ts, claudeLineItemExtraction.ts (Claude) | Yes | Mocked, tested |
| DOC-008 | View Extraction Progress | Admin, Super Admin | RFQ Detail > Documents Tab | UI polls GET /api/rfqs/:id | rfq_documents (extraction_progress, extraction_status) | FE: RfqDocumentsTab.tsx, RfqDetailPage.tsx | Yes | Done |
| DOC-009 | View Extraction Status | Admin, Super Admin | RFQ Detail > Documents Tab | UI shows status badge | rfq_documents (extraction_status) | FE: RfqDocumentsTab.tsx | Yes | Done |
| DOC-010 | Download RFQ Document | Authenticated | RFQ Detail > Documents Tab | GET /api/rfqs/:id/documents/:docId/download | rfq_documents | FE: RfqDocumentsTab.tsx; BE: rfqController.ts | Yes | Done |
| DOC-011 | Delete Individual Document | Admin, Super Admin | RFQ Detail > Documents Tab | DELETE /api/rfqs/:id/documents/:docId | rfq_documents, rfq_line_items (source_document_id) | FE: RfqDocumentsTab.tsx; BE: rfqController.ts, rfqService.ts | Yes | Done (API test only) |
| DOC-012 | Delete Document Group | Admin, Super Admin | RFQ Detail > Documents Tab | DELETE /api/rfqs/:id/document-group/:groupId | rfq_documents (all in group), related rfq_line_items | FE: RfqDocumentsTab.tsx; BE: rfqController.ts, rfqService.ts | Yes | Done |
| DOC-013 | Re-extract Document | Admin, Super Admin | RFQ Detail > Documents Tab | POST /api/rfqs/:id/documents/:docId/extract (re-run) | rfq_documents, rfq_line_items | BE: rfqService.ts, lineItemExtraction.ts | Yes | Done (API test only) |
| DOC-014 | Merge Document Groups | Admin, Super Admin (auto on group upload) | RFQ Detail > Documents Tab | Automatic merge on group upload | rfq_documents (group_merged flag) | FE: RfqDocumentsTab.tsx; BE: rfqService.ts | Yes | Done |
| DOC-015 | Prevent Duplicate Document Upload | Admin, Super Admin | RFQ Detail > Documents Tab | Hash-based check | rfq_documents (file_hash) | BE: rfqService.ts | Yes | Done (API test only) |
| DOC-016 | Extract Email Body Text | User | RFQ Detail (email preview) | POST /api/rfqs/:id/extract-email | UI only (not stored) | FE: RfqDetailPage.tsx; BE: rfqController.ts | Yes | Mocked, tested |

---

## 5. LINE ITEMS MANAGEMENT

| ID | Feature | User Role | Screen | API Endpoint | Tables | RFQ Source Files | Works in RFQ? | Status |
|---|---|---|---|---|---|---|---|---|
| LINE-001 | View Line Items List | Authenticated | RFQ Detail > Line Items Panel | GET /api/rfqs/:id (includes line items) | rfq_line_items | FE: RfqLineItemsPanel.tsx, RfqDetailPage.tsx | Yes | Done |
| LINE-002 | Create Line Item Manually | Admin, Super Admin | RFQ Detail > Line Items Panel | POST /api/rfqs/:id/line-items | rfq_line_items | FE: LineItemFields.tsx, RfqDetailPage.tsx; BE: rfqController.ts, rfqService.ts | Yes | Done |
| LINE-003 | Edit Line Item Fields | Admin, Super Admin | RFQ Detail > Line Items Panel (inline edit) | PATCH /api/rfqs/:id/line-items/:lineId | rfq_line_items | FE: LineItemFields.tsx; BE: rfqController.ts, rfqService.ts | Yes | Done |
| LINE-004 | Delete Line Item | Admin, Super Admin | RFQ Detail > Line Items Panel | DELETE /api/rfqs/:id/line-items/:lineId | rfq_line_items (soft-delete via deactivation) | FE: RfqLineItemsPanel.tsx; BE: rfqController.ts, rfqService.ts | Yes | Done (API test only) |
| LINE-005 | Deactivate Line Item with Reason | Admin, Super Admin | RFQ Detail > Line Items Panel | POST /api/rfqs/:id/line-items/:lineId/active (with reason) | rfq_line_items (is_active, inactive_reason, deactivated_at) | FE: RfqLineItemsPanel.tsx; BE: rfqController.ts, rfqService.ts | Yes | Done |
| LINE-006 | Mark Line Item as Inactive | Admin, Super Admin | RFQ Detail > Line Items Panel (toggle) | POST /api/rfqs/:id/line-items/:lineId/active?active=false | rfq_line_items (is_active) | FE: RfqLineItemsPanel.tsx; BE: rfqController.ts | Yes | Done |
| LINE-007 | Mark Line Item as Active | Admin, Super Admin | RFQ Detail > Line Items Panel (toggle) | POST /api/rfqs/:id/line-items/:lineId/active?active=true | rfq_line_items (is_active) | FE: RfqLineItemsPanel.tsx; BE: rfqController.ts | Yes | Done |
| LINE-008 | Filter Line Items by Status | Authenticated | RFQ Detail > Line Items Panel | UI filter on loaded data | rfq_line_items (status, is_active) | FE: RfqLineItemsPanel.tsx, RfqDetailPage.tsx | Yes | Done |
| LINE-009 | View Line Item Full Details | Authenticated | RFQ Detail > Line Items Panel (expand row) | UI shows inline details | rfq_line_items | FE: RfqLineItemsPanel.tsx, RfqHistoryExpand.tsx | Yes | Done |
| LINE-010 | View Line Item History | Authenticated | RFQ Detail > Line Items Panel (expand) | UI reads from activity log | rfq_activity_logs | FE: RfqHistoryList.tsx | Yes | Built, not tested |
| LINE-011 | Supersede Line Item | Admin, Super Admin | RFQ Detail (via split/merge) | POST /api/rfqs/:id/line-items/supersede | rfq_line_items (parent_line_id, superseded_by) | FE: RfqLineItemsPanel.tsx; BE: rfqService.ts, lineSplitService.ts | Yes | Done (API test only) |
| LINE-012 | Split Line Item | Admin, Super Admin | RFQ Detail > Line Items Panel (manual) | POST /api/rfqs/:id/line-items + deactivate parent | rfq_line_items (parent_line_id) | FE: RfqLineItemsPanel.tsx; BE: rfqService.ts | Yes | Built, not tested |
| LINE-013 | Mark Lines as Draft | System | RFQ Detail (auto on extraction) | Auto set during document extraction | rfq_line_items (is_draft) | BE: lineItemExtraction.ts | Yes | Done |
| LINE-014 | Commit Draft Lines (make permanent) | Admin, Super Admin | RFQ Detail > Action button | POST /api/rfqs/:id/commit-drafts | rfq_line_items (is_draft=false) | FE: RfqDetailPage.tsx; BE: rfqController.ts, rfqService.ts | Yes | Not in RFQ project (drafts are committed on save) |
| LINE-015 | View Line Item Extraction Source | Authenticated | RFQ Detail > Line Items (source document badge) | UI shows document name | rfq_line_items (source_document_id) | FE: RfqLineItemsPanel.tsx | Yes | Built, not tested |
| LINE-016 | Count Active vs Inactive Lines | Authenticated | RFQ Detail > Header stats | UI calculation | rfq_line_items (is_active) | FE: RfqDetailPage.tsx | Yes | Done |

---

## 6. PRODUCT & MANUFACTURER MATCHING

| ID | Feature | User Role | Screen | API Endpoint | Tables | RFQ Source Files | Works in RFQ? | Status |
|---|---|---|---|---|---|---|---|---|
| MATCH-001 | Start Product Matching Job | Admin, Super Admin | RFQ Detail > Line Items (action) | POST /api/rfqs/:id/start-product-matching | rfqs (product_matching_status), rfq_activity_logs | FE: RfqDetailPage.tsx; BE: rfqController.ts, productMatchService.ts (Claude) | Yes | Done |
| MATCH-002 | AI Extract Product Options from Line | System | RFQ Detail (async during matching) | Automatic via Claude | rfq_line_item_product_matches | BE: claudeProductMatch.ts, lineItemExtraction.ts | Yes | Mocked, tested |
| MATCH-003 | Confirm Suggested Product Match | Admin, Super Admin | RFQ Detail > Line Item (expand) | POST /api/rfqs/:id/line-items/:lineId/confirm-product-match | rfq_line_item_product_matches (match_status=CONFIRMED) | FE: RfqDetailPage.tsx; BE: rfqController.ts, rfqService.ts | Yes | Done (API test only) |
| MATCH-004 | Reject Product Match | Admin, Super Admin | RFQ Detail > Line Item (expand) | UI - no endpoint (just deselect) | rfq_line_item_product_matches (soft rejection) | FE: RfqDetailPage.tsx | Partial | Not in RFQ project (no reject action) |
| MATCH-005 | View Multiple Product Options per Line | Authenticated | RFQ Detail > Line Item (expand) | GET /api/rfqs/:id includes all options | rfq_line_item_product_matches (option_index) | FE: RfqDetailPage.tsx | Yes | Built, not tested |
| MATCH-006 | View Product Details in Match | Authenticated | RFQ Detail > Line Item (match card) | UI from cached data | products, manufacturers | FE: RfqDetailPage.tsx | Yes | Done |
| MATCH-007 | Search & Link Product Manually | Admin, Super Admin | RFQ Detail > Line Item (manual selection) | POST /api/rfqs/:id/line-items/:lineId/confirm-product-match | rfq_line_item_product_matches | FE: RfqDetailPage.tsx; BE: rfqController.ts | Yes | Not in RFQ project (no manual product link) |
| MATCH-008 | View Match Confidence/Method | Authenticated | RFQ Detail > Line Item | UI shows match_method and match_status | rfq_line_item_product_matches (match_method) | FE: RfqDetailPage.tsx | Yes | Done |
| MATCH-009 | Product Matching Progress Status | Admin, Super Admin | RFQ Detail > Header badge | GET /api/rfqs/:id | rfqs (product_matching_status) | FE: RfqDetailPage.tsx | Yes | Done |
| MATCH-010 | List Products Master | Admin, Super Admin | /masters/products | GET /api/products (?q, page, pageSize) | products | FE: ProductPages.tsx; BE: productController.ts, productDb.ts | Yes | Done |
| MATCH-011 | Create Product | Admin, Super Admin | /masters/products/new | POST /api/products | products | FE: ProductPages.tsx; BE: productController.ts, productService.ts | Yes | Done |
| MATCH-012 | Update Product | Admin, Super Admin | /masters/products/:id | PATCH /api/products/:id | products | FE: ProductPages.tsx; BE: productController.ts, productService.ts | Yes | Done |
| MATCH-013 | Delete Product | Admin, Super Admin | /masters/products/:id | DELETE /api/products/:id | products (cascade check) | FE: ProductPages.tsx; BE: productController.ts | Yes | Done |
| MATCH-014 | Link Manufacturer to Product | Admin, Super Admin | /masters/products/:id (edit) | PATCH /api/products/:id or POST /api/manufacturers/:id/products | product_manufacturers | FE: ProductPages.tsx; BE: productController.ts | Yes | Done |
| MATCH-015 | View Product-Manufacturer Pairs | Authenticated | Line Item details | UI shows manufacturer + part number | product_manufacturers | FE: RfqDetailPage.tsx | Yes | Done |
| MATCH-016 | List Manufacturers Master | Admin, Super Admin | /masters/manufacturers | GET /api/manufacturers (?q, page, pageSize) | manufacturers | FE: ManufacturerPages.tsx; BE: manufacturerController.ts, manufacturerDb.ts | Yes | Done |
| MATCH-017 | Create Manufacturer | Admin, Super Admin | /masters/manufacturers/new | POST /api/manufacturers | manufacturers | FE: ManufacturerPages.tsx; BE: manufacturerController.ts, manufacturerService.ts | Yes | Done |
| MATCH-018 | Update Manufacturer | Admin, Super Admin | /masters/manufacturers/:id | PATCH /api/manufacturers/:id | manufacturers | FE: ManufacturerPages.tsx; BE: manufacturerController.ts, manufacturerService.ts | Yes | Done |
| MATCH-019 | Delete Manufacturer | Admin, Super Admin | /masters/manufacturers/:id | DELETE /api/manufacturers/:id | manufacturers (check constraints) | FE: ManufacturerPages.tsx; BE: manufacturerController.ts | Yes | Done |
| MATCH-020 | Mark Manufacturer as "Can Sell Directly" | Admin, Super Admin | /masters/manufacturers/:id (edit) | PATCH /api/manufacturers/:id | manufacturers (can_sell_directly) | FE: ManufacturerPages.tsx; BE: manufacturerController.ts | Yes | Done (API test only) |
| MATCH-021 | View Manufacturer Hierarchy (Parent/Child) | Admin, Super Admin | /masters/manufacturers | UI optional display | manufacturers (parent_id) | FE: ManufacturerPages.tsx | Partial | Done (API test only) |

---

## 7. SUPPLIER MATCHING & MANAGEMENT

| ID | Feature | User Role | Screen | API Endpoint | Tables | RFQ Source Files | Works in RFQ? | Status |
|---|---|---|---|---|---|---|---|---|
| SUPP-001 | AI Match Suppliers to Line Items | Admin, Super Admin (async) | RFQ Detail > Action button | POST /api/rfqs/:id/start-supplier-matching | rfq_line_item_supplier_matches, rfq_activity_logs | BE: supplierMatchService.ts (Claude), claudeProductMatch.ts | Yes | Done |
| SUPP-002 | Confirm Suggested Supplier Match | Admin, Super Admin | RFQ Detail > Line Item > Suppliers panel | POST /api/rfqs/:id/line-items/:lineId/supplier-matches/:supplierId/confirm | rfq_line_item_supplier_matches (match_status=CONFIRMED) | FE: UnifiedSuppliersPanel.tsx; BE: rfqController.ts | Yes | Done |
| SUPP-003 | Reject Supplier Match | Admin, Super Admin | RFQ Detail > Line Item > Suppliers panel | POST /api/rfqs/:id/line-items/:lineId/supplier-matches/:supplierId/reject | rfq_line_item_supplier_matches (match_status=REJECTED) | FE: UnifiedSuppliersPanel.tsx; BE: rfqController.ts | Yes | Done |
| SUPP-004 | Add Supplier Manually to Line | Admin, Super Admin | RFQ Detail > Line Item > Suppliers panel (search) | POST /api/rfqs/:id/line-items/:lineId/supplier-matches | rfq_line_item_supplier_matches | FE: UnifiedSuppliersPanel.tsx, NewSupplierForm.tsx; BE: rfqController.ts | Yes | Done |
| SUPP-005 | Create New Supplier Inline | Admin, Super Admin | RFQ Detail > Line Item > Suppliers panel (new supplier form) | POST /api/suppliers + POST /api/rfqs/:id/line-items/:lineId/supplier-matches | suppliers, rfq_line_item_supplier_matches | FE: NewSupplierForm.tsx; BE: supplierController.ts, rfqController.ts | Yes | Done |
| SUPP-006 | View Unified Suppliers Panel | Authenticated | RFQ Detail > Line Items (Suppliers tab) | UI shows all suppliers for line | rfq_line_item_supplier_matches | FE: UnifiedSuppliersPanel.tsx | Yes | Done |
| SUPP-007 | View Supplier Match Confidence | Authenticated | RFQ Detail > Line Item > Suppliers panel | UI shows match_method, match_status | rfq_line_item_supplier_matches | FE: UnifiedSuppliersPanel.tsx | Yes | Done |
| SUPP-008 | Set Supplier Selection as Final | Admin, Super Admin | RFQ Detail > Line Item > Suppliers panel (radio/checkbox) | POST /api/rfqs/:id/line-items/:lineId/supplier-selection | rfq_line_item_supplier_matches (selection_status) | FE: UnifiedSuppliersPanel.tsx; BE: rfqController.ts | Yes | Done |
| SUPP-009 | List Suppliers Master | Authenticated (all); Admin manages | /masters/suppliers | GET /api/suppliers (?q, country, status, page, pageSize) | suppliers | FE: SupplierPages.tsx; BE: supplierController.ts, supplierDb.ts | Yes | Done |
| SUPP-010 | Create Supplier | Admin, Super Admin | /masters/suppliers/new | POST /api/suppliers | suppliers | FE: SupplierPages.tsx, NewSupplierForm.tsx; BE: supplierController.ts, supplierService.ts | Yes | Done |
| SUPP-011 | Update Supplier Details | Admin, Super Admin | /masters/suppliers/:id | PATCH /api/suppliers/:id | suppliers | FE: SupplierPages.tsx; BE: supplierController.ts, supplierService.ts | Yes | Done |
| SUPP-012 | Delete Supplier | Admin, Super Admin | /masters/suppliers/:id | DELETE /api/suppliers/:id | suppliers (check constraints) | FE: SupplierPages.tsx; BE: supplierController.ts | Yes | Done |
| SUPP-013 | Search Suppliers by Name/Email | Authenticated | /masters/suppliers or RFQ Detail inline | GET /api/suppliers?q= | suppliers | FE: SupplierPages.tsx, UnifiedSuppliersPanel.tsx; BE: supplierDb.ts | Yes | Done |
| SUPP-014 | Filter Suppliers by Country | Admin, Super Admin | /masters/suppliers | GET /api/suppliers?country= | suppliers (country) | FE: SupplierPages.tsx; BE: supplierDb.ts | Yes | Done (API test only) |
| SUPP-015 | Filter Suppliers by Status (Active/Inactive) | Admin, Super Admin | /masters/suppliers | GET /api/suppliers?status=ACTIVE | suppliers (status) | FE: SupplierPages.tsx; BE: supplierDb.ts | Yes | Done |
| SUPP-016 | View Supplier Capabilities | Admin, Super Admin | /masters/suppliers/:id (Capabilities tab) | GET /api/suppliers/:id/capabilities | supplier_manufacturers, supplier_categories | FE: SupplierPages.tsx; BE: supplierController.ts | Yes | Done |
| SUPP-017 | Manage Supplier Manufacturers | Admin, Super Admin | /masters/suppliers/:id (Capabilities) | POST /api/suppliers/:id/capabilities (manufacturers) | supplier_manufacturers | FE: SupplierMatchingSection.tsx; BE: supplierController.ts | Yes | Done (API test only) |
| SUPP-018 | Manage Supplier Product Categories | Admin, Super Admin | /masters/suppliers/:id (Capabilities) | POST /api/suppliers/:id/capabilities (categories) | supplier_categories | FE: SupplierMatchingSection.tsx; BE: supplierController.ts | Yes | Done |
| SUPP-019 | Link Supplier to Manufacturer | Admin, Super Admin | /masters/suppliers/:id (optional field) | PATCH /api/suppliers/:id (manufacturer_id) | suppliers (manufacturer_id) | FE: SupplierPages.tsx; BE: supplierController.ts | Yes | Done (API test only) |
| SUPP-020 | Mark Supplier Type (Local/International) | Admin, Super Admin | /masters/suppliers/new or :id (edit) | POST/PATCH /api/suppliers | suppliers (supplier_type) | FE: SupplierPages.tsx; BE: supplierController.ts | Yes | Done |
| SUPP-021 | Customer Material Code Memory | System | Matching process | Automatic save when confirmed | customer_material_codes | BE: productMatchService.ts | Yes | Done (API test only) |

---

## 8. SUPPLIER ENQUIRIES & EMAIL INTEGRATION

| ID | Feature | User Role | Screen | API Endpoint | Tables | RFQ Source Files | Works in RFQ? | Status |
|---|---|---|---|---|---|---|---|---|
| ENQ-001 | View Enquiries Tab | Authenticated | RFQ Detail > Enquiries Tab | GET /api/rfqs/:id includes enquiries | rfq_supplier_enquiries, rfq_supplier_enquiry_items | FE: RfqEnquiriesTab.tsx, RfqDetailPage.tsx | Yes | Done |
| ENQ-002 | Preview Supplier Enquiry Email | Admin, Super Admin | RFQ Detail > Enquiries Panel (preview) | POST /api/rfqs/:id/enquiries/preview (or GET cached) | UI construction from line items | FE: EnquiryPreviewDialog.tsx; BE: rfqController.ts, enquiryContent.ts | Yes | Done |
| ENQ-003 | Create Supplier Enquiries (Draft) | Admin, Super Admin | RFQ Detail > Enquiries Panel | POST /api/rfqs/:id/enquiries | rfq_supplier_enquiries, rfq_supplier_enquiry_items | FE: RfqEnquiriesTab.tsx; BE: rfqController.ts, rfqService.ts | Yes | Done |
| ENQ-004 | Send Enquiries to Suppliers | Admin, Super Admin | RFQ Detail > Enquiries Panel (send button) | POST /api/rfqs/:id/enquiries/send | rfq_supplier_enquiries, rfq_supplier_enquiry_replies, user_microsoft_accounts | FE: RfqEnquiriesTab.tsx; BE: rfqController.ts, enquiryMailService.ts, gmailApi.ts, microsoftGraph.ts | Yes | Mocked, tested |
| ENQ-005 | Automatically Poll Supplier Replies | System | Background job | Auto poll via mailPoller.ts | rfq_supplier_enquiry_replies, rfq_supplier_enquiries | BE: mailPoller.ts, intakePoller.ts | Yes | Mocked, tested |
| ENQ-006 | AI Summarize Supplier Reply | System | RFQ Detail > Enquiries Panel | Auto on reply received | rfq_supplier_enquiry_replies (ai_summary) | BE: enquiryReplyAi.ts (Claude) | Yes | Mocked, tested |
| ENQ-007 | View Supplier Reply Summary | Authenticated | RFQ Detail > Enquiries Panel (expand) | UI shows cached ai_summary | rfq_supplier_enquiry_replies | FE: RfqEnquiriesTab.tsx | Yes | Mocked, tested |
| ENQ-008 | View Full Supplier Reply | Authenticated | RFQ Detail > Enquiries Panel (expand) | UI shows body_text | rfq_supplier_enquiry_replies | FE: RfqEnquiriesTab.tsx | Yes | Built, not tested |
| ENQ-009 | Enquiry Status Tracking | Authenticated | RFQ Detail > Enquiries Panel (status badge) | GET /api/rfqs/:id | rfq_supplier_enquiries (status) | FE: RfqEnquiriesTab.tsx | Yes | Done |
| ENQ-010 | Connect Microsoft 365 Mailbox (Profile) | Authenticated | /profile (Mail Settings) | GET /api/mail/microsoft/connect + GET /api/auth/microsoft/callback | user_microsoft_accounts | FE: ProfilePage.tsx, RfqMailboxSettings.tsx; BE: microsoftOAuth.ts, mailController.ts | Yes | Mocked, tested |
| ENQ-011 | Disconnect Microsoft 365 Mailbox | Authenticated | /profile (Mail Settings) | DELETE /api/mail/microsoft | user_microsoft_accounts | FE: ProfilePage.tsx; BE: mailController.ts | Yes | Mocked, tested |
| ENQ-012 | Check Microsoft 365 Connection Status | Authenticated | /profile (Mail Settings) | GET /api/mail/microsoft/status | user_microsoft_accounts | FE: ProfilePage.tsx; BE: mailController.ts | Yes | Mocked, tested |
| ENQ-013 | Incoming RFQ Mailbox Configuration (Super Admin) | Super Admin | RFQ Queue top-right settings | GET /api/mail/rfq-mailbox | rfq_intake_mailbox | FE: RfqMailboxSettings.tsx; BE: mailController.ts | Yes | Mocked, tested |
| ENQ-014 | Connect Common RFQ Mailbox (Microsoft 365) | Super Admin | Incoming RFQs settings popup | GET /api/mail/rfq-mailbox/connect/microsoft + GET /api/auth/microsoft/callback | rfq_intake_mailbox | FE: RfqMailboxSettings.tsx; BE: mailController.ts, microsoftOAuth.ts | Yes | Mocked, tested |
| ENQ-015 | Connect Common RFQ Mailbox (Gmail) | Super Admin | Incoming RFQs settings popup | GET /api/mail/rfq-mailbox/connect/gmail + GET /api/auth/google/callback | rfq_intake_mailbox | FE: RfqMailboxSettings.tsx; BE: mailController.ts, gmailApi.ts | Yes | Mocked, tested |
| ENQ-016 | Disconnect Common RFQ Mailbox | Super Admin | Incoming RFQs settings popup | DELETE /api/mail/rfq-mailbox | rfq_intake_mailbox | FE: RfqMailboxSettings.tsx; BE: mailController.ts | Yes | Mocked, tested |
| ENQ-017 | View Incoming RFQs (from mailbox) | Super Admin | RFQ Queue (Unassigned view) | Auto fetched from rfq_intake_emails | rfq_intake_emails, rfqs | FE: RfqQueuePage.tsx; BE: auto created by intakePoller.ts | Yes | Mocked, tested |
| ENQ-018 | Manually Check RFQ Mailbox | Super Admin | Incoming RFQs settings popup (Check Now) | POST /api/mail/rfq-mailbox/check | rfq_intake_emails | FE: RfqMailboxSettings.tsx; BE: mailController.ts, intakeMailbox.ts | Yes | Mocked, tested |
| ENQ-019 | View Incoming RFQ Emails List | Super Admin | Incoming RFQs settings popup | GET /api/mail/rfq-mailbox/emails | rfq_intake_emails | FE: RfqMailboxSettings.tsx; BE: mailController.ts | Yes | Mocked, tested |
| ENQ-020 | Auto-Create RFQ from Email | System | Background job | Auto on mailbox poll | rfqs, rfq_intake_emails | BE: intakeMailbox.ts, intakeParser.ts | Yes | Mocked, tested |
| ENQ-021 | Extract RFQ Header from Email Subject/Body | System | Background job | Automatic via Claude | rfqs (header fields), rfq_intake_emails | BE: intakeParser.ts, headerExtraction.ts | Yes | Mocked, tested |

---

## 9. TEMPLATES & FIELD MANAGEMENT

| ID | Feature | User Role | Screen | API Endpoint | Tables | RFQ Source Files | Works in RFQ? | Status |
|---|---|---|---|---|---|---|---|---|
| TMPL-001 | List Templates | Authenticated | RFQ Detail > Choose Template OR /masters/templates | GET /api/templates (?q, status, page, pageSize) | line_item_templates | FE: TemplatePages.tsx, RfqDetailPage.tsx; BE: templateController.ts, templateDb.ts | Yes | Done |
| TMPL-002 | Create Template | Admin, Super Admin | /masters/templates/new | POST /api/templates | line_item_templates, line_item_template_fields | FE: TemplatePages.tsx; BE: templateController.ts, templateService.ts | Yes | Done |
| TMPL-003 | Edit Template Fields | Admin, Super Admin | /masters/templates/:id (edit) | PATCH /api/templates/:id | line_item_templates, line_item_template_fields | FE: TemplatePages.tsx, TemplateCustomFields.tsx; BE: templateController.ts, templateService.ts | Yes | Done |
| TMPL-004 | Delete/Deactivate Template | Admin, Super Admin | /masters/templates/:id | POST /api/templates/:id/deactivate | line_item_templates (status=INACTIVE) | FE: TemplatePages.tsx; BE: templateController.ts, templateService.ts | Yes | Done (API test only) |
| TMPL-005 | Set Primary Template | Super Admin | /masters/templates (action) | POST /api/templates/:id/primary | line_item_templates (is_primary) | FE: TemplatePages.tsx; BE: templateController.ts | Yes | Done (API test only) |
| TMPL-006 | Choose Template for RFQ | Admin, Super Admin | RFQ Detail > Choose Template dialog | POST /api/rfqs/:id/choose-template | rfqs (template_id, template_snapshot) | FE: RfqDetailPage.tsx; BE: rfqController.ts, rfqService.ts | Yes | Done |
| TMPL-007 | View Template Field Catalog | Admin, Super Admin | /masters/templates (field picker) | GET /api/templates/field-catalog | Hardcoded in code (fieldCatalog.ts) | FE: TemplateCustomFields.tsx; BE: templateController.ts | Yes | Done (API test only) |
| TMPL-008 | Add Custom Field to Template | Admin, Super Admin | /masters/templates/:id > Custom Fields | UI field builder | line_item_template_fields (custom_* columns) | FE: TemplateCustomFields.tsx; BE: templateService.ts | Yes | Done (API test only) |
| TMPL-009 | Configure Field Requirement Level | Admin, Super Admin | /masters/templates/:id (required dropdown) | PATCH /api/templates/:id | line_item_template_fields (required) | FE: TemplateCustomFields.tsx; BE: templateService.ts | Yes | Done (API test only) |
| TMPL-010 | Show/Hide Field from Supplier View | Admin, Super Admin | /masters/templates/:id (checkbox) | PATCH /api/templates/:id | line_item_template_fields (show_to_supplier) | FE: TemplateCustomFields.tsx; BE: templateService.ts | Yes | Done (API test only) |
| TMPL-011 | Suggest Field Values | Admin, Super Admin | /masters/templates/:id (suggestion button) | POST /api/templates/:id/suggest-fields | UI helper (Claude-based) | FE: TemplateCustomFields.tsx; BE: templateController.ts, fieldSuggestion.ts | Yes | Mocked, tested |
| TMPL-012 | View Default Template (8 fields) | Admin, Super Admin | /masters/templates | UI shows "Default" | line_item_templates (is_default) | FE: TemplatePages.tsx | Yes | Done |
| TMPL-013 | View RFQ-Specific Template Snapshot | Authenticated | RFQ Detail (embedded) | GET /api/rfqs/:id | rfqs (template_snapshot) | FE: RfqDetailPage.tsx | Yes | Done |
| TMPL-014 | Custom Field Values on Line Items | Authenticated | RFQ Detail > Line Items | UI renders based on template | rfq_line_items (extra_fields JSONB) | FE: RfqLineItemsPanel.tsx | Yes | Done (API test only) |
| TMPL-015 | Extract Template-Specific Fields from Document | System (async) | Background job | Automatic during document extraction | rfq_line_items (extra_fields) | BE: extraFieldValues.ts (Claude via headerExtraction) | Yes | Mocked, tested |

---

## 10. NOTIFICATIONS & ACTIVITY TRACKING

| ID | Feature | User Role | Screen | API Endpoint | Tables | RFQ Source Files | Works in RFQ? | Status |
|---|---|---|---|---|---|---|---|---|
| ACT-001 | Log RFQ Activity | System | Background (every change) | Auto insert via rfqService.ts | rfq_activity_logs | BE: activityDb.ts | Yes | Done |
| ACT-002 | View Activity Timeline | Authenticated | RFQ Detail > Activity Drawer | UI shows rfq_activity_logs | rfq_activity_logs | FE: RfqActivityDrawer.tsx, RfqDetailPage.tsx | Yes | Done |
| ACT-003 | Filter Activity by Event Type | Authenticated | RFQ Detail > Activity Drawer | UI filter on loaded data | rfq_activity_logs (event_type) | FE: RfqActivityDrawer.tsx | Yes | Not in RFQ project (no such filter) |
| ACT-004 | Show Claude Token Usage in Activity | Authenticated | RFQ Detail > Activity Drawer (AI operations) | UI shows token_usage, token_cost | rfq_activity_logs (input_tokens, output_tokens, token_cost) | FE: RfqActivityDrawer.tsx | Yes | Mocked, tested |
| ACT-005 | Toast Notifications on Action | User | RFQ Detail / Queue (bottom right) | UI via sonner library | N/A | FE: Components using toast.success/error | Yes | Done |

---

## 11. AI & CLAUDE INTEGRATION

| ID | Feature | User Role | Screen | API Endpoint | Tables | RFQ Source Files | Works in RFQ? | Status |
|---|---|---|---|---|---|---|---|---|
| AI-001 | Extract Header Fields from Document | System (async) | Background during doc upload | POST to Claude API | rfqs (header_fields), rfq_activity_logs | BE: headerExtraction.ts, claudeLimiter.ts | Yes | Mocked, tested |
| AI-002 | Extract Line Items from Document | System (async) | Background during doc upload | POST to Claude API | rfq_line_items, rfq_activity_logs | BE: claudeLineItemExtraction.ts, lineItemExtraction.ts, claudeLimiter.ts | Yes | Mocked, tested |
| AI-003 | Match Products to Line Items | System (async) | RFQ Detail > Action button | POST to Claude API | rfq_line_item_product_matches, rfq_activity_logs | BE: claudeProductMatch.ts, productMatchService.ts, claudeLimiter.ts | Yes | Mocked, tested |
| AI-004 | Match Suppliers to Line Items | System (async) | RFQ Detail > Action button | POST to Claude API | rfq_line_item_supplier_matches, rfq_activity_logs | BE: claudeProductMatch.ts, supplierMatchService.ts, claudeLimiter.ts | Yes | Done |
| AI-005 | Summarize Supplier Reply Email | System (async) | Background on email receive | POST to Claude API | rfq_supplier_enquiry_replies (ai_summary), rfq_activity_logs | BE: enquiryReplyAi.ts, claudeLimiter.ts | Yes | Mocked, tested |
| AI-006 | Extract RFQ from Email Subject/Body | System (async) | Background on mailbox poll | POST to Claude API | rfqs, rfq_intake_emails | BE: headerExtraction.ts, intakeParser.ts | Yes | Mocked, tested |
| AI-007 | Suggest Custom Field Values | System (on-demand) | /masters/templates/:id (button) | POST to Claude API | line_item_template_fields | BE: fieldSuggestion.ts | Yes | Mocked, tested |
| AI-008 | Claude Rate Limiting | System | Background jobs | Semaphore-based queue | N/A | BE: claudeLimiter.ts (max concurrency) | Yes | Built, not tested |
| AI-009 | Token Usage Tracking | System | Activity log display | Auto-tracked on each Claude call | rfq_activity_logs (input_tokens, output_tokens, token_cost) | BE: extractionTokens.ts, activity logging | Yes | Mocked, tested |
| AI-010 | Resume Failed Extractions on Restart | System | Auto on server startup | Check RESUME_EXTRACTIONS_ON_START env | rfq_documents (extraction_status=FAILED/RUNNING) | BE: rfqService.ts, draftCleanup.ts | Yes | Done (API test only) |

---

## 12. DATA EXPORT & DOWNLOAD

| ID | Feature | User Role | Screen | API Endpoint | Tables | RFQ Source Files | Works in RFQ? | Status |
|---|---|---|---|---|---|---|---|---|
| EXP-001 | Download RFQ Document (PDF/Excel/Word) | Authenticated | RFQ Detail > Documents Tab | GET /api/rfqs/:id/documents/:docId/download | rfq_documents | FE: RfqDocumentsTab.tsx; BE: rfqController.ts | Yes | Done |
| EXP-002 | Export Enquiry Email as Draft | Admin, Super Admin | RFQ Detail > Enquiries Panel | UI copy-to-clipboard or download | N/A (email content) | FE: EnquiryPreviewDialog.tsx | Partial | Not in RFQ project (no copy or download) |

---

## 13. HEALTH & SYSTEM STATUS

| ID | Feature | User Role | Screen | API Endpoint | Tables | RFQ Source Files | Works in RFQ? | Status |
|---|---|---|---|---|---|---|---|---|
| SYS-001 | Health Check Endpoint | Public | N/A | GET /api/health | N/A | BE: healthController.ts, healthRoutes.ts | Yes | Done (API test only) |
| SYS-002 | Database Connection Status | System | Health check | GET /api/health (includes DB check) | N/A | BE: healthService.ts | Yes | Done (API test only) |

---

## 14. DRAFT & TEMPORARY STATE MANAGEMENT

| ID | Feature | User Role | Screen | API Endpoint | Tables | RFQ Source Files | Works in RFQ? | Status |
|---|---|---|---|---|---|---|---|---|
| DRAFT-001 | Save RFQ Draft in Frontend LocalStorage | User | RFQ Detail (auto-save) | No backend endpoint (client-side only) | LocalStorage | FE: rfqDraft.ts, RfqDetailPage.tsx | Yes | Not in RFQ project (no localStorage draft) |
| DRAFT-002 | Mark Extracted Lines as Draft | System | RFQ Detail > Line Items (badge) | Auto during extraction | rfq_line_items (is_draft) | BE: lineItemExtraction.ts | Yes | Done |
| DRAFT-003 | Commit All Draft Lines | Admin, Super Admin | RFQ Detail > Action button | POST /api/rfqs/:id/commit-drafts | rfq_line_items (is_draft=false) | FE: RfqDetailPage.tsx; BE: rfqController.ts, rfqService.ts | Yes | Not in RFQ project (drafts are committed on save) |
| DRAFT-004 | Auto-cleanup Orphaned Drafts | System | Background on startup | Automatic | rfq_line_items (is_draft, created_at) | BE: draftCleanup.ts | Yes | Built, not tested |
| DRAFT-005 | Re-extract Document (Reset Drafts) | Admin, Super Admin | RFQ Detail > Documents Tab | POST /api/rfqs/:id/documents/:docId/extract (reset) | rfq_documents, rfq_line_items (is_draft reset) | BE: rfqService.ts, resetDocumentForRerun function | Yes | Done (API test only) |

---

## 15. EVIDENCE, INTAKE AND SUPPLIER COMPLIANCE (v1.2, 29 Dec 2026)

Tested with simulated AI and email only.

- Intake saves the original email and its attachments and starts extraction. The same email or the same RFQ No. never creates a second RFQ.
- Every extracted value has its document, page or sheet, text and confidence. The **Spec review** tab verifies, corrects or asks for clarification.
- Supplier matching cannot start until every mandatory field is verified or has an approved exception.
- Suppliers have an approval status, certificates (typed or CSV import) and restrictions. Section 16 says how they are used.
- Key actions are written to `audit_events`. The database refuses changes and deletes there.
- Stored mailbox tokens are encrypted.

## 16. ELIGIBILITY, APPROVALS, SENDING AND REPLIES (v1.3, 29 Dec 2026)

Tested with simulated AI and email only. This section replaces ENQ-002 to ENQ-005 above where they differ.

- Each supplier on a line is Eligible, Review or Blocked, with reasons and a score breakdown. A blocked supplier cannot be ticked without an approved exception. A line with no usable supplier raises a sourcing task.
- Shortlists, enquiries and exceptions need approval under versioned rules. With no matching rule, approval is refused. Nobody approves their own request, and a rejection needs a reason. If the content changes, the approval no longer counts.
- Enquiries have versions: Draft, Pending approval, Approved, Sent, Superseded. Editing an approved or sent version makes a new one. The same version is never sent twice, so there is no resend.
- Sending goes through a queue with limited retries. When a result is unknown, Sent Items is checked before another try. Cancelling an RFQ stops queued emails.
- Reply files are saved. A later reply with files replaces the earlier quote, and the original is kept. Late replies are marked. Replies that cannot be placed go to **Unplaced replies**.
- `npm run accuracy --workspace backend` scores extraction against labelled RFQs.

## 17. QUOTES, COMPARISON, AWARD AND DASHBOARD (v1.4, 29 Dec 2026)

Tested with simulated AI and email only.

- A quote is read from each reply. The buyer checks it against the source text and confirms it. A value that is not in the document stays empty. A quote can also be typed by hand.
- Confirmed quotes are compared line by line on landed cost and lead time, with the score breakdown. Offers that cannot be scored show the reason.
- The buyer awards each line to one supplier; different lines can go to different suppliers. Choosing another than the best score needs a written reason. A super admin approves (placeholder rule), and a changed quote cancels the request.
- A submitted award keeps its rates, inputs and scores.
- Dashboard for all roles; users see their own RFQs only. The RFQ list shows the next action and the days until closing.
- Audit trail as CSV and an evidence pack as ZIP for each RFQ.
- Not built: splitting one line's quantity between suppliers, automatic exchange rates, customer quotation from the award.

# CROSS-REFERENCE ANALYSIS

## Screens Without Linked Features
✅ All major screens have at least one feature linked.

## Endpoints Without Linked Features
✅ All endpoints have features.

## Tables Without Linked Features
- `rfq_status_events`: Linked to ACT-002 (activity tracking)
- `customer_material_codes`: Linked to SUPP-021 (memory)
- `rfq_intake_emails`: Linked to ENQ-020, ENQ-021
- All other tables are properly linked.

---

# PROBLEMS FOUND IN THE RFQ PROJECT CODE AND FIXED HERE

- Dates were read back one day early in time zones ahead of UTC, such as India.
- Removing a document group always failed with "Invalid group ID".
- Deleting a manufacturer or supplier still in use gave a server error on PostgreSQL 18.
- The matching button could stay disabled after extraction until the page was reloaded.
- Deleting an RFQ left its uploaded files on disk.
- The "Add supplier" list went blank after adding a supplier.

# KNOWN PROBLEM, NOT FIXED

- A deleted user stays signed in until their session token expires.

# EXTERNAL SERVICES & API KEYS REQUIRED

| Service | Purpose | Env Vars | Required? | Notes |
|---|---|---|---|---|
| Claude API (Anthropic) | Document extraction, product/supplier matching, email summarization, field suggestion | ANTHROPIC_API_KEY, ANTHROPIC_MODEL, CLAUDE_MAX_CONCURRENCY | Optional (features degrade) | Fallback if no key: manual work only |
| Microsoft 365 OAuth | User profile mail, common RFQ mailbox connection | MICROSOFT_CLIENT_ID, MICROSOFT_CLIENT_SECRET, MICROSOFT_TENANT_ID, MICROSOFT_REDIRECT_URI | Optional | Required for email features (enquiries, intake) |
| Google OAuth | Gmail common RFQ mailbox connection | GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI | Optional | Alternative to Microsoft; for intake mailbox only |
| Gmail Service Account | Automated Gmail access (app credentials mode) | GMAIL_SERVICE_ACCOUNT_EMAIL, GMAIL_SERVICE_ACCOUNT_PRIVATE_KEY | Optional | Used if no interactive Gmail OAuth; for intake mailbox only |
| PostgreSQL Database | Data persistence | DATABASE_URL | Required | Neon, Railway, or local |
| JWT Secret | Session token signing | JWT_SECRET, JWT_EXPIRES_IN | Required | Generated/configured manually |

---

# MCP SERVER RESULT

Built in `mcp-server` with 53 tools. Tested on 27 December 2026. Four tools for the approval steps were added on 29 December 2026; those have only been type-checked.

- Full run of every tool against the running app, with results checked: 93 checks passed.
- Every tool also called through MCP Inspector. Tools that change something were taken only as far as the confirmation step or a refusal there.
- Email tools use the simulated mailbox. No real email is sent.
- 9 approved tools were not built. `mcp-server/README.md` lists them with the reasons.

The section below is the original proposal, kept for reference.

---

# PROPOSED ARCHITECTURE FOR PROTOTYPE v2 (WITH MCP SERVER)

## 1. **Core Layers** (Same as RFQ, enhanced)
   - **Frontend**: React 19 + Vite + TypeScript (unchanged)
   - **Backend**: Express + Node.js (unchanged)
   - **Database**: PostgreSQL (unchanged)
   - **MCP Server**: New standalone Node.js service exposing RFQ data/operations as MCP tools

## 2. **MCP Server Features** (NEW)
   The MCP server will expose RFQ operations to Claude and other AI clients:
   - **Read Tools**: Get RFQ, list RFQs, get line items, get suppliers, etc.
   - **Write Tools**: Create line items, update matches, set supplier selection, send enquiries
   - **Analysis Tools**: Summarize RFQ, calculate metrics, extract insights
   - **Integration Tools**: Connect/disconnect mail, trigger extractions

## 3. **Build Order** (Recommended)

### **Phase 1: Foundation (Weeks 1-2)**
- [ ] Database schema (copy from RFQ Project, v1.0 release ready)
- [ ] Authentication (copy from RFQ, JWT + 3 roles)
- [ ] Core masters (Manufacturers, Products, Suppliers) CRUD
- [ ] User management (Super Admin only)

### **Phase 2: RFQ Core (Weeks 3-4)**
- [ ] RFQ create/list/detail/delete
- [ ] RFQ assignment workflow
- [ ] RFQ status transitions
- [ ] Activity logging

### **Phase 3: Document & Extraction (Weeks 5-6)**
- [ ] Document upload (PDF, Excel, Word)
- [ ] Document text extraction (file parsing)
- [ ] Claude integration for header extraction
- [ ] Line item extraction via Claude
- [ ] Progress tracking

### **Phase 4: Matching (Weeks 7-8)**
- [ ] Product matching (Claude-based)
- [ ] Supplier matching (Claude-based)
- [ ] Confirmation workflows
- [ ] Template system (line item templates)

### **Phase 5: Enquiries & Mail (Weeks 9-10)**
- [ ] Microsoft 365 OAuth + mail polling
- [ ] Create enquiries
- [ ] Send enquiries via email
- [ ] Receive and store replies
- [ ] AI summarization of replies
- [ ] Common RFQ mailbox (auto-intake)

### **Phase 6: MCP Server (Weeks 11-12)**
- [ ] MCP protocol setup
- [ ] Read-only tools (Get RFQ, list items, etc.)
- [ ] Write tools (Create line, update match, etc.)
- [ ] Analysis tools (Summarize, metrics, insights)
- [ ] Tool error handling & schemas

### **Phase 7: Polish & Testing (Weeks 13-14)**
- [ ] End-to-end testing
- [ ] MCP client integration testing
- [ ] Performance optimization
- [ ] Documentation

---

# DEPENDENCIES & LIBRARIES

| Package | Purpose | Current Version | Type |
|---|---|---|---|
| @anthropic-ai/sdk | Claude API client | ^0.127.0 | Backend |
| bcryptjs | Password hashing | ^3.0.3 | Backend |
| cors | CORS middleware | ^2.8.5 | Backend |
| dotenv | Environment config | ^16.5.0 | Backend |
| express | Web framework | ^5.1.0 | Backend |
| helmet | Security headers | ^8.1.0 | Backend |
| jsonwebtoken | JWT signing/validation | ^9.0.3 | Backend |
| jszip | ZIP file handling | ^3.10.2 | Backend |
| multer | File upload handling | ^2.4.0 | Backend |
| pdf-lib | PDF text extraction | ^1.17.1 | Backend |
| pg | PostgreSQL client | ^8.16.0 | Backend |
| tsx | TypeScript executor | ^4.19.4 | Backend |
| unpdf | PDF parsing utility | ^1.8.1 | Backend |
| word-extractor | Word doc parsing | ^1.0.4 | Backend |
| xlsx | Excel file parsing | ^0.18.5 | Backend |
| zod | Schema validation | ^3.25.28 | Backend |
| react | UI framework | ^19.2.6 | Frontend |
| react-dom | React DOM rendering | ^19.2.6 | Frontend |
| react-router-dom | Client routing | ^7.17.0 | Frontend |
| @radix-ui/* | UI components (8 packages) | ^1-^2 | Frontend |
| tailwindcss | CSS framework | ^4.1.13 | Frontend |
| lucide-react | Icon library | ^0.544.0 | Frontend |
| sonner | Toast notifications | ^2.0.7 | Frontend |
| date-fns | Date utilities | ^4.4.0 | Frontend |

---

# QUESTIONS FOR USER BEFORE PROCEEDING

## ✅ Clarifications Needed:

1. **MCP Server Integration**: Should the MCP server be a separate process or embedded in the existing Express backend?
2. **Data Replication**: For the MCP server, should it read from the same PostgreSQL database or maintain a separate copy?
3. **Feature Scope**: Any features from the RFQ Project you want to skip or modify in the prototype?
4. **Authentication**: Should the MCP server require API keys separate from the web app's JWT tokens?
5. **Deployment**: Will this be deployed on Railway like the RFQ Project, or locally?
6. **External Services**: Should we include Microsoft 365 & Gmail integration in Phase 5, or skip for MVP?

---

**Status**: ✅ Ready for user review and approval before implementation.

Generated: 2026-12-27
