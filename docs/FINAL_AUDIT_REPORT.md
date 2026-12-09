# EHSA Final Audit Report

**Audit date:** 2026-12-03  
**Scope:** Local EHSA workspace only. No external targets, production records,
or real SMS destinations were used. This is a source review and local-test
report, not a penetration-test certification.

This is a historical audit snapshot. Password and Flask debug findings shown
as fixed below were resolved afterward; current status is in
`reports/SECURITY_AUDIT.md`. Operational deployment blockers remain.

## 1. Project Overview

EHSA is a browser-based exam management project made up of a static
HTML/CSS/vanilla JavaScript frontend and two backend services. The initial
source inventory contained 167 files across `frontend/` (92), `backend/` (59),
`database/` (7), `docs/` (4), and `scripts/` (5); this audit adds two docs and
populates the previously empty root README. The root also contains
dependency manifests, `.env.example`, `.gitignore`, the setup `README.md`
added during this audit (the original file was empty), and VS Code
configuration. There is no `.git` directory, so Git status,
history, and a Git checkpoint could not be inspected or created.

## 2. Architecture Findings

- Node.js `backend/server.js` serves the website, administers Admin
  authentication/roles, and uses `backend/data/ehsa.sqlite` for Admin and
  legacy examination/student operations.
- Flask `backend/app/` owns registration, registration approval, SMS records,
  student management, and related SQLAlchemy data. It uses `DATABASE_URL`, or
  `backend/data/ehsa-domain.sqlite` by default.
- Legacy student authentication is implemented separately and reads the
  Node/SQLite database.
- `database/schema.sql` and numbered migrations target the Flask/MySQL
  registration store; they do not migrate the Node Admin database.
- The architecture, API, and database documentation was corrected to describe
  these boundaries. A single shared identity/data store is not implemented.

## 3. Frontend Audit

- Inventory: `frontend/index.html`, 32 `frontend/pages/*.html` files, 10 CSS
  files, 46 JavaScript files, one demo CSV, and two images.
- Local HTML `href`/`src`/`action` and CSS `url(...)` references were scanned;
  no missing local references were found.
- Thirteen page files are zero bytes: `404.html`, `admin-activity-log.html`,
  `admin-allocation.html`, `admin-exams.html`, `admin-guidelines.html`,
  `admin-halls.html`, `admin-invigilators.html`, `admin-notices.html`,
  `admin-print-center.html`, `admin-students.html`, `forgot-password.html`,
  `seating-engine.html`, and `student-seat.html`. These pages are unfinished
  and must not be presented as working modules.
- Admin Signup was checked at a 375 CSS-pixel viewport: all seven requested
  fields are present, there is no College Name field or horizontal overflow,
  and no browser console error was observed after fixing its input markup.
- The Admin Signup password mismatch state was checked in-browser; it showed
  an inline error and did not send the signup request.
- The small `exam-hall.jpg` asset is 82,779 bytes. Full page-by-page visual,
  interaction, accessibility, and desktop/tablet/mobile testing was not
  completed; blank pages and unavailable services limit end-to-end coverage.

## 4. Backend Audit

- Flask route modules include student authentication, registration and
  resubmission, Admin registration review/documents/decisions, student CRUD
  and CSV import/export, and the SMS delivery-receipt callback.
- Node provides Admin sessions, Co-Admin signup/approval/permissions, legacy
  student authentication, and exam/room/seating APIs.
- Request validation and database-backed flows have focused automated
  coverage. Unimplemented exam eligibility, seating-to-registration,
  hall-ticket, QR-verification, and attendance integrations remain blockers
  for using these interfaces as a complete institutional system.
- No local Node, Flask, or MySQL listener was available at final service
  checks. The integration tests use temporary databases and do not prove
  production service connectivity.

## 5. Database Audit

- The local Node SQLite schema contains Admin, session, audit, student,
  examination, room, seating, QR-scan, and attendance tables with several
  uniqueness and lookup indexes.
- The local Flask domain SQLite file was empty at inspection. The automated
  Flask tests use temporary databases.
- MySQL schema/migrations could not be executed or verified: neither a MySQL
  client nor a local MySQL service was available.
- The two database stores and migration paths are distinct; migration,
  backup, restore, and cross-store reconciliation need staging verification.
- No production records were changed or used for tests.

## 6. Authentication Audit

- Admin passwords are scrypt-hashed and sessions are server-side, HttpOnly,
  SameSite cookies. Pending Co-Admins cannot sign in; the Main Admin assigns
  modules during approval.
- The alternate Flask launcher previously enabled debug; it now explicitly
  starts with `debug=False`.
- Flask student authentication checks session/account state and approved
  registration status in the tested routes.
- This historical audit recorded short passwords as permitted. The current
  implementation now requires at least 8 characters in student registration,
  Co-Admin signup and CLI provisioning; see `reports/SECURITY_AUDIT.md`.
- Production Flask configuration previously substituted a fixed QR secret
  when the environment value was absent. It now fails closed if production
  lacks `QR_SECRET_KEY`, consistent with the Flask session-secret check.
- Account recovery and institutional credential-rotation workflows were not
  verified against a live service.

## 7. Security Audit

| # | Severity | File | Lines | Vulnerability | Confidence |
|---|----------|------|-------|---------------|------------|
| 1 | 🟡 MEDIUM | `backend/app/routes/registrations.py` | 189–195 | Student passwords could previously be one character. **Fixed:** minimum length is now 8. | 9/10 |
| 2 | 🟡 MEDIUM | `backend/server.js` | 354–356 | Admin signup previously accepted short passwords. **Fixed:** minimum length is now 8. | 9/10 |
| 3 | 🟡 MEDIUM | `backend/create-admin.js` | 111–118 | Admin CLI provisioning previously accepted short passwords. **Fixed:** minimum length is now 8. | 9/10 |
| 4 | 🟡 MEDIUM | `backend/run.py` | 8–11 | Alternate Flask launcher enabled debug mode. **Fixed:** launcher keeps debug disabled. | 8/10 |
| 4 | 🟡 MEDIUM | `backend/app/routes/admin_students.py` | 434–480 | Formula-prefixed user-controlled cells could be interpreted by spreadsheet software. **Fixed** by prefixing unsafe cell values with an apostrophe. | 9/10 |
| 5 | 🟡 MEDIUM | `backend/app/config/settings.py` | 40–42 | Production previously fell back to a fixed QR secret. **Fixed** by requiring `QR_SECRET_KEY` in production and adding a regression test. | 9/10 |
| 6 | 🟡 MEDIUM | `package-lock.json` | `node_modules/glob` entry | `npm audit` found six moderate advisory instances through the unused `exceljs` dependency tree. **Fixed** by removing the unreferenced package; `npm audit` now reports zero vulnerabilities. | npm audit |

Other reviewed controls include same-origin checks for writes, parameterized
queries/ORM operations, Admin module authorization, secure session cookies,
upload validation, and response headers. No further exploitable issue was
confirmed in the reviewed scope. This does not establish that the site is
unhackable or that all runtime paths are secure.

## 8. Feature Testing

- Node test suite covers Admin auth/session protection, signup, pending
  restriction, migration, Co-Admin approval and module access, dashboard
  statistics, and seating: **8 tests passed**.
- Flask suite covers student registration/authentication, Admin student APIs,
  CSV import/export, role permissions, and SMS-related registration flows:
  **22 tests passed**.
- A new CSV regression case verifies formula and control-prefixed fields are
  neutralized.
- A new settings regression case verifies production rejects a missing or
  template-valued QR secret.
- These tests use local temporary data and mocked provider behavior. No real
  SMS was sent and no provider delivery was claimed.

## 9. Mobile Responsiveness

The Admin Signup form was checked at 375 CSS pixels with no horizontal
overflow. This is not a full responsive certification of every page; several
pages are empty and complete device/browser coverage remains required.

## 10. Performance Findings

- The checked raster image is 82,779 bytes; the avatar SVG is 341 bytes.
- No repeatable performance benchmark of dashboard/API queries or real MySQL
  was performed because the services were unavailable. No latency claims are
  made.

## 11. Dependency Audit

- `npm audit --omit=dev` initially reported six moderate findings via
  `exceljs` → archiver/rimraf → glob. A source search found no `exceljs`
  usage; the package was removed rather than applying the suggested breaking
  forced downgrade. Final `npm audit --omit=dev`: **0 vulnerabilities**.
- `pip-audit`, Bandit, and Ruff were not installed in either the system Python
  or workspace virtual environment. Python dependency CVEs and lint findings
  therefore remain unverified.
- `python -m pip check` passed in both Python environments; `npm ls --all`
  showed a valid tree after the removal.
- No broad dependency upgrades were performed.

## 12. Bugs Found

| ID | Severity | Affected file/location | Description and impact | Recommended action |
|----|----------|------------------------|------------------------|--------------------|
| EHSA-01 | MEDIUM | `backend/app/routes/admin_students.py:436–474` | Spreadsheet formula injection in exported text fields could execute when opened in spreadsheet software. | Escape formula/control prefixes; fixed and regression-tested. |
| EHSA-02 | MEDIUM | `backend/app/config/settings.py:40–44` | Fixed QR secret could be used in production if unset, weakening tokens if QR signing is later connected. | Require production secret; fixed and tested. |
| EHSA-03 | MEDIUM | `backend/server.js:355`, `backend/create-admin.js:113`, `backend/app/routes/registrations.py:191` | Very short passwords were accepted, increasing risk of account compromise. | Fixed: enforce a minimum of 8 characters in all three creation paths. |
| EHSA-04 | MEDIUM | `package-lock.json` (removed `exceljs` dependency tree) | Audit advisories in an unused dependency tree. | Remove unused dependency; fixed, audit clean. |
| EHSA-05 | MEDIUM | Thirteen `frontend/pages/*.html` files listed in Section 3 (0 bytes) | Zero-byte pages cannot render their named feature. | Implement from approved requirements or remove/hide routes before exposing them. |
| EHSA-06 | MEDIUM | `backend/data/ehsa-domain.sqlite` and MySQL migration path | Local registration DB is empty and MySQL migrations were not run; production registration setup is unverified. | Initialize and verify a staging DB before deployment. |
| EHSA-07 | MEDIUM | Node and Flask database boundary (see `docs/architecture.md`) | Admin/legacy identity and registration data remain in separate stores; cross-store workflows can diverge. | Document ownership and define reconciliation/consolidation before relying on cross-store workflows. |
| EHSA-08 | LOW | `README.md` (previously 0 bytes); `docs/architecture.md`, `docs/api-documentation.md`, `docs/database-design.md`, `database/migrations/README.md` | Documentation was empty or described a future/planned architecture instead of the current hybrid and existing migrations. | Add a setup overview and document implemented services/migrations; documentation updated. |
| EHSA-09 | LOW | `.gitignore` upload paths | Uploaded documents/photos were not excluded from source-control candidates. | Ignore upload contents while retaining `.gitkeep`; fixed. |

For each fixed issue, the regression results are listed in Section 8. File
line numbers can shift as the project changes; route names and symbols above
identify the affected code.

## 13. Bugs Fixed

1. Neutralized spreadsheet formula/control prefixes in every student CSV
   export cell and added an export regression test.
2. Required a configured QR secret in production and added a settings test.
3. Removed unused `exceljs`, eliminating its moderate advisory dependency
   chain without a forced breaking downgrade.
4. Excluded uploaded documents/photos from future source-control additions
   while preserving upload-folder `.gitkeep` files.
5. Added a concise root setup guide and rewrote the architecture, API,
   database, and migration docs to accurately describe the two-service/
   two-database design, existing migration order, and known gaps.

## 14. Tests Executed

- `npm.cmd audit --omit=dev` — passed; zero reported vulnerabilities after
  removing unused `exceljs`.
- `npm.cmd test` — passed; 8/8 tests.
- `python -m unittest discover -s backend\tests -v` — passed; 22/22 tests.
- `python -m py_compile` on changed Python source/tests — passed.
- Pylance file syntax checks on changed Python source/tests — no syntax errors.
- `node --check` on changed JavaScript files — passed.
- HTML local reference and CSS local asset scans — no missing references.
- Browser check of Admin Signup — requested fields, responsive width,
  password-mismatch validation, and console checked.
- Production configuration test — missing/template `QR_SECRET_KEY` rejected.
- MySQL/client checks — unavailable; no MySQL listener/client.

One intermediate CSV regression assertion initially expected a leading tab to
survive the input sanitizer; the test was corrected to seed a legacy database
value directly. The final focused and full suites pass.

## 15. Tests Failed

No failures remain in the final test runs. The intermediate test-fixture
failure described in Section 14 was resolved. Static security scanners and
MySQL integration could not run because their tools/services were unavailable.

## 16. Remaining Issues

- Thirteen zero-byte pages are unfinished.
- Exam/room/seating/ticket/QR/attendance screens are not fully integrated with
  registration eligibility and authoritative database records.
- Admin and Flask registration stores are not unified.
- Local Flask domain SQLite is empty; MySQL schema/migrations require staging
  verification.
- The current 8-character minimum is fixed in source; production verification
  and deployment remain pending.
- `pip-audit`, Bandit, and Ruff checks remain outstanding.
- Full page-by-page responsive/accessibility/browser checks, real provider
  sandbox checks, backup restore, and production proxy/TLS checks were not
  performed.
- The root README remains empty.

## 17. Deployment Readiness

**CONDITIONALLY READY — no critical blocker was confirmed in the locally
tested scope, but substantial feature integration, database setup, service
configuration, and staging verification remain. Not ready for production
release.**

See `DEPLOYMENT_CHECKLIST.md` for required staging and deployment gates.

## 18. Final Recommendations

1. Retain the enforced 8-character minimum in all three account-creation
   paths and verify the policy in staging before enabling real accounts.
2. Complete or hide all blank feature pages and avoid implying unfinished
   seating/QR/attendance features are operational.
3. Initialize and test the Flask database and MySQL migrations in staging,
   with backup/restore verification.
4. Decide how Admin identities, approved student records, and exam eligibility
   share a consistent source of truth.
5. Run Python dependency/security tools in an approved environment and
   complete page-by-page browser/accessibility tests.
6. Configure secrets, HTTPS, cookies, uploads, monitoring, SMS sandbox, and
   operational recovery before production review.
