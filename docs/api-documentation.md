# EHSA API Reference

EHSA currently exposes APIs from both the Node.js service and the Flask
service. Run Node on port 3000 for the website and Admin API. Run Flask on
port 5001 for student registration and registration-management APIs. API
responses use JSON unless an endpoint returns a file or an empty success
response. Protected endpoints require the applicable server-issued session.

## Node.js service

Admin authentication, Co-Admin management, the Admin dashboard summary, and
legacy student authentication/operations are handled by
`backend/server.js`. Route handlers and their request/response behavior are
defined in that file. Admin writes enforce same-origin requests. Main Admin
approval is required before a Co-Admin can log in; module permissions are
checked server-side.

- Examination records expose `examType` and `seatingMode` (`PAIRED` or
  `SINGLE`). `SEMESTER` and `END_SEMESTER` default to `SINGLE`; sessional types
  default to `PAIRED`. Admins configure ordered Technical/Core branch groups
  with `GET` and `PUT /api/admin/exams/{examId}/pairings`; branch categories are
  sourced from Flask, and pairing rules lock after a draft plan is generated.
  Paired generation requires at least one valid group, pairs only students in
  those groups, and persists unmatched students for the draft preview rather
  than seating them with an incompatible branch. `POST
  /api/admin/seating/generate` checks the selected halls' physical bench
  capacity for that mode, assigns zero-padded `T01`, `T02`, etc. bench numbers,
  and returns allocated and pending-pair counts.
- Existing published seat numbers using a `B` bench prefix are migrated to the
  corresponding `T` prefix when the Node database initializes. Conflicting
  legacy and `T`-prefixed seat numbers stop initialization with an explicit
  error rather than overwriting an allocation.
- Published examinations for QR verification: `GET /api/admin/qr/exams`.
- Ticket verification and QR check-in: `POST /api/admin/qr/verify` with
  `examId` and the scanned `token`.
- Attendance register and manual correction:
  `GET /api/admin/attendance?examId=...` and `POST /api/admin/attendance`
  with `examId`, `studentId`, and `status` (`PRESENT` or `ABSENT`).
- Attendance CSV export:
  `GET /api/admin/attendance/export.csv?examId=...`.
  These endpoints require an Admin session with seating-module permission and
  same-origin validation for writes. QR tickets are hash-verified, encrypted
  at rest, expiry-checked, and single-use for attendance.
- Student hall-and-seat lookup: `POST /api/student/seat-lookup` with
  `rollNumber` and ISO `dateOfBirth`. It requires an active student session,
  validates same-origin requests, and limits each client IP to 20 attempts per
  15 minutes. The roll number must match the signed-in account; Flask then
  verifies the DOB and active/approved status before the Node service returns
  published, non-cancelled allocations. DOB is never returned. A valid
  student without a published allocation receives `status: "not_published"`.
  The PDF endpoint `/api/student/seat-lookup.pdf` uses the same authorization.

## Flask service

The following route families are registered by the Flask application:

- Student account authentication and portal: `/api/student/auth/*`,
  `/api/student/me`, `/api/student/photo`, `/api/student/notices`, and
  `/api/student/examinations`.
- Student self-registration, status, and resubmission:
  `/api/student/registration`, `/api/student/registration/status`, and
  `/api/student/registration/resubmit`.
- Admin registration review, document review, approval decisions, and SMS
  retry: `/api/admin/registrations/*`.
- Admin student and branch management, mapped CSV/XLS/XLSX preview, validation,
  commit, history/error reports, template download, filtered/selected export,
  and statistics: `/api/admin/students/*` and `/api/admin/branches`.
- Student examination, published seating, hall-ticket, PDF, and QR endpoints:
  `/api/student/examinations*` (all require the authenticated student's session).
- Internal identity verification used by the Node hall-and-seat lookup:
  `POST /internal/seat-lookup/identity`; it requires the authenticated
  student's session and same-origin request. Keep the Flask service listener
  private; the website endpoint is the Node route above.
- SMS delivery receipt: `/api/webhooks/msg91/delivery`.

The endpoint implementations are in `backend/routes/`,
`backend/controllers/`, and `backend/app/routes/`. Consult those handlers and
the route tests for exact fields, status codes, and authorization behavior.
Published Student Portal seating and hall tickets are read from the existing
Node SQLite seating-plan tables. Student eligibility is sourced from the Flask
database during seat generation.

## Current gaps

- The project does not yet publish a generated OpenAPI specification.
- Node Admin authentication and Flask registration data use separate
  databases by default.
- MySQL migration execution and live provider callbacks require institution
  configuration and have not been verified against production services.
