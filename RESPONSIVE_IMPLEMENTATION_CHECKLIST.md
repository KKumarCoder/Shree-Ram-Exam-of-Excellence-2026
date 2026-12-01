# RESPONSIVE IMPLEMENTATION CHECKLIST — SHREE 2027 OLYMPIAD

## Step 1: Audit & Baseline
- [x] Inspect complete client & server folder structure, dependencies, routes, models, and CSS.
- [x] Inventory all public routes (`/` + 17 `portalRoutes` + `/about`, `/prizes`, `/scholarships`, `/exam-guide`, `/register`, `/status`, `/certificate`, `/shreeexpolive`, `/hero-designs`).
- [x] Inventory all admin modules (`login`, `dashboard`, `registrations`, `payments`, `recovery`, `reminders`, `admit_cards`, `whatsapp` [8 tabs], `checkin`, `settings`, `duplicates`, `reports`, `StudentDetailModal`, `CheckInResultDialog`).
- [x] Create `PROJECT_RESPONSIVE_AUDIT.md`.
- [ ] Create baseline git checkpoint before editing application code.

## Step 2: Shared Design System, Breakpoints & Theme Architecture
- [ ] Align shared CSS custom properties (surfaces, borders, text, semantic success/warning/danger/info pastels & dark-mode surfaces) in `client/src/theme.css` and `client/src/admin/admin-theme.css`.
- [ ] Unify theme management (`client/src/theme.js` / `ThemeToggle.jsx` / `AdminTopbar.jsx` / `theme-init.js`) supporting **Light**, **Dark**, and **System** theme modes without white flash and keeping `data-theme` + `.dark` class in sync across tabs/components.
- [ ] Build reusable responsive UI helpers/components (`client/src/components/ResponsiveUI.jsx` + responsive utilities CSS):
  - `ResponsiveFilterSheet` (mobile drawer/sheet for filters with active badge count, Apply & Reset)
  - `MobileBottomNav` & `MobileMoreSheet` (app-like mobile admin bottom navigation + overflow drawer)
  - `ResponsiveDataView` / `MobileRecordCard` pattern (desktop/tablet table -> mobile cards without duplicating state)
  - `ThemeModeControl` (Light / Dark / System selector for header/admin)
  - `ResponsiveModal` / accessible dialog sizing across `320px+`

## Step 3: Public Website Responsive & Dark Mode Transformation
- [ ] Audit & refine global overflow protection (`html, body`, `.shell`), fluid typography, and header/drawer (`PortalHeader.jsx`, `portal-header.css`).
- [ ] Refine Homepage (`Home.jsx`, `home-redesign.css`, `animated-hero.css`, `subject-carousel.css`, `home-updates.css`, `RegistrationOffer.jsx`, `Footer.jsx`) for `320px–1024px` + Dark Mode.
- [ ] Refine School & Portal pages (`SchoolPages.jsx`, `school-pages.css`, `PortalPages.jsx`, `PortalComponents.jsx`, `PublicGuidance.jsx`, `portal.css`, `ExtraPages.jsx`, `HeroDesigns.jsx`) for mobile tables (`scholarships`, `exam-pattern`), visual sizing, and Dark Mode.
- [ ] Refine `Status.jsx` (remove hardcoded inline hex styles on Pay ₹149 & Certificate buttons/cards, clean `320px` summary layout, responsive button stacks).
- [ ] Refine `ShreeExpoLive.jsx` & `shree-expo-live.css` (mobile `320px` hero/pass layout, single-col pass grid `<480px`, modal scroll safety).

## Step 4: Student Registration Form (`Register.jsx` & `registration-progress.css`)
- [ ] Fix narrow mobile (`320px–430px`) stepper, single-column spacing, `>= 44px` touch inputs, and in-place WhatsApp OTP bar wrapping/stacking.
- [ ] Make photo upload card, preview/change actions, declaration checkbox, Step 2 payment summary (`₹149`), and Step 5 confirmation card responsive and fully Dark Mode compatible (remove hardcoded light hex colors).
- [ ] Preserve all validation, field types (`inputMode`), Class 11 stream logic, sibling add flow, resume flow, and Razorpay checkout behavior.

## Step 5: Complete Admin ERP Responsive & Dark Mode Redesign
- [ ] **Admin Shell (`AdminLayout`, `AdminSidebar`, `AdminTopbar`):**
  - Preserve desktop layout (`>= 1024px`).
  - Tablet (`768px–1023px`): smooth drawer sidebar, compact search, clean topbar spacing.
  - Mobile (`< 768px`): app-style topbar with expandable search, **Bottom Navigation Bar**, **More Drawer** for all 11 modules, and safe bottom content padding.
- [ ] **Admin Login (`Admin.jsx`):** Theme-aware inputs/surfaces and responsive padding.
- [ ] **Overview (`DashboardOverview.jsx`):** Theme-aware badges, 2-col compact mobile KPI grid (`360px+`, 1-col `320px`), mobile cards for Recent Applications.
- [ ] **Registrations & Payment Review (`AdminRecords.jsx`, `admin-records.css`):**
  - Mobile Filter Drawer (`Filter` button with active count badge) + preserved search & XLSX/PDF/CSV exports.
  - Mobile Student & Payment Cards with status pills, full info hierarchy, and quick icon/text actions (`View`, `Remind`, `PDF`, `Edit`, `Delete`, `Approve`, `Reject`).
  - Responsive Edit, Reject, Proof Preview & Delete Modals on `320px+` screens + full Dark Mode.
- [ ] **Incomplete Applications (`PaymentRecoveryDashboard.jsx`):** Responsive scheduler banner, compact metrics, mobile candidate cards, Dark Mode polish.
- [ ] **Reminder Center (`ReminderCenterView.jsx`):** Mobile log cards with wrapped error messages, responsive scheduler card, Dark Mode.
- [ ] **Admit Cards (`AdmitCardView.jsx`):** Responsive search toolbar, mobile candidate cards with Download PDF CTA, Dark Mode.
- [ ] **WhatsApp Center (`WhatsAppCenter.jsx`):** Mobile scrollable tabs, mobile cards for Messages & OTP Logs, replace all ~15 hardcoded light hex styles with theme variables for complete Dark Mode, responsive Test Modal.
- [ ] **Exam Check-in (`Admin.jsx` + `AttendanceRecords.jsx`):** Responsive QR reader frame (`max-width: 100%`), mobile Filter Drawer & Attendance Cards, Send Certificate CTA, responsive Edit Modal, Dark Mode.
- [ ] **Event Settings (`Admin.jsx` + `PortalEditor.jsx`):** Mobile single-col grids inside settings & PortalEditor collapsible panels, Dark Mode.
- [ ] **Suspected Duplicates (`DuplicateAuditView.jsx`):** Responsive cluster comparison cards on mobile + responsive Supersede modal, Dark Mode.
- [ ] **Reports & Exports (`ReportsView.jsx`):** Fix `minmax(320px, 1fr)` overflow on 320px, responsive export button groups, Dark Mode.
- [ ] **Student Detail Modal (`StudentDetailModal.jsx`):** Mobile full-screen/sheet dialog, theme-aware reminder log table/cards, Dark Mode.

## Step 6: Verification, Regression & Responsive Testing
- [ ] Build production client bundle (`npm run build`) and run server test suite (`npm test`).
- [ ] Run automated viewport & theme audit across Mobile (`320×568`, `360×800`, `375×812`, `390×844`, `414×896`, `430×932`), Tablet (`768×1024`, `820×1180`, `1024×768`), and Desktop (`1280×720`, `1366×768`, `1440×900`, `1920×1080`) in both Light & Dark mode.
- [ ] Verify zero horizontal overflow (`scrollWidth <= innerWidth`), zero console errors, functional navigation/forms/filters/exports.
- [ ] Capture screenshots of key mobile/tablet/desktop screens and inspect visually.
- [ ] Generate `RESPONSIVE_FINAL_REPORT.md`, `RESPONSIVE_TEST_REPORT.md`, and `FEATURE_COMPLETION_MATRIX.md`.
