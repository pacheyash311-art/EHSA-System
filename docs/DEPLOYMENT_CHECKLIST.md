# EHSA Deployment Checklist

**Current status: CONDITIONAL — do not deploy as a production examination
operations system until the unchecked integration and feature items are
resolved and reviewed.**

## Application and environment

- [ ] Use a supported Node.js version (22.13 or later) and Python version
  (3.10 or later); install dependencies from the lock/requirements files.
- [ ] Create production `.env` outside the frontend and source control.
- [ ] Set `FLASK_ENV=production` and `NODE_ENV=production`.
- [ ] Set distinct, randomly generated `FLASK_SECRET_KEY` and `QR_SECRET_KEY`.
      Flask startup now rejects missing or template-valued production keys.
- [ ] Configure provider/database credentials using a secret manager or
  protected environment file; never expose values to browser assets or logs.
- [ ] Configure a trusted HTTPS reverse proxy; set forwarded host/protocol
  headers only at that proxy and enable HSTS there after HTTPS is verified.
- [ ] Verify `Secure`, `HttpOnly`, and `SameSite` session-cookie behavior
  through the production proxy.
- [ ] Configure least-privilege service accounts and restrictive filesystem
  permissions for database, uploaded files, and backups.
- [ ] Confirm `backend/uploads/` and database files remain excluded from
  version control.

## Database and recovery

- [ ] Decide and document the intended database boundary. Admin and legacy
  student authentication use Node/SQLite by default; Flask registration uses
  its own SQLite database or the configured MySQL `DATABASE_URL`.
- [ ] Create production database backups and test recovery against a separate
  restore target before migrations.
- [ ] Apply `database/schema.sql` and MySQL migrations `0001`, `0002`, and
  `0003` to a
  staging database first; verify them against the exact supported MySQL
  version.
- [ ] Create the required Flask registration schema and branch records; the
  audited local `ehsa-domain.sqlite` was empty.
- [ ] Verify uniqueness, foreign keys, indexes, migration rollback/recovery,
  and startup behavior using a non-production copy.
- [ ] Keep backup encryption, retention, access control, and restore
  procedures documented and exercised.

## Administrator and student access

- [ ] Provision the first Main Admin using the interactive one-time setup
  command in a private terminal; do not use a shared or recorded password.
- [ ] Verify Main Admin login, logout, session expiry, and account recovery.
- [ ] Verify pending, rejected, suspended, and disabled accounts cannot sign
  in.
- [ ] Verify Co-Admin approval, least-privilege module assignment, deactivation,
  and unauthorized URL/API denial.
- [ ] Confirm the institutional college name and contact details are configured
  consistently in the Admin and registration services.
- [ ] Verify in staging that student registration, Co-Admin signup and CLI
  provisioning enforce a minimum password length of 8 characters while
  retaining their existing maximums; admin password reset also requires at
  least 8 characters.
- [ ] Test student registration, duplicate rejection, corrections, approval,
  secure document access, and student-only dashboard access in staging.

## Feature readiness

- [ ] Complete and test the currently empty HTML pages listed in
  `FINAL_AUDIT_REPORT.md`; do not expose blank feature links.
- [ ] Verify approved Flask student records flow through seat generation and
  published Student Portal hall tickets in staging; finish remaining QR
  verification and attendance integration.
- [ ] Verify that ineligible or unapproved students cannot receive seats or
  hall tickets.
- [ ] Configure MSG91 credentials and approved DLT templates in a sandbox;
  verify provider acceptance, authenticated delivery callbacks, duplicate
  prevention, retry behavior, and accurate status display.
- [ ] Do not represent SMS as Delivered without provider confirmation.

## Release validation

- [ ] Run `npm.cmd audit --omit=dev`, `npm.cmd test`, and
  `python -m unittest discover -s backend\tests -v`.
- [ ] Run an approved Python dependency/security scanner when available;
  `pip-audit`, Bandit, and Ruff were not installed during this audit.
- [ ] Test desktop, tablet, and mobile layouts, keyboard/focus behavior, error
  states, and every visible button/link in a production-like staging build.
- [ ] Verify static asset paths, CSP, security headers, error handling,
  rate-limits, audit logs, and privacy-aware operational logs.
- [ ] Confirm monitoring, health checks, incident response, backup alerts,
  log retention, and rollback procedures.
- [ ] Obtain an independent deployment/security review and institution
  approval before production release.
