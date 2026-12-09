# EHSA Database Design

EHSA currently has two database layers; they are not a single unified schema.

## Node.js and legacy SQLite

`backend/data/ehsa.sqlite` is the default store for Admin identities, roles,
permissions, sessions, audit events, legacy student accounts, and the Node
examination/room/seating tables. Its schema and additive startup migrations
are defined in `backend/database.js`. The local SQLite file is excluded by
`.gitignore`.

## Flask registration database

Flask/SQLAlchemy uses `DATABASE_URL` when configured. Without it, the default
is `backend/data/ehsa-domain.sqlite`. The Flask models cover registration,
student profile, document, approval, audit, SMS, and related domain records.
`database/schema.sql` and the numbered SQL files under `database/migrations/`
are the MySQL setup path for this database; they do not migrate the Node Admin
database.

## Integrity and operational requirements

- Keep the database stores and their migrations distinct unless a planned,
  tested consolidation is approved.
- Take a protected backup before production schema changes; never test schema
  migrations against production records.
- Admin credentials, uploaded documents, and student data must not be copied
  into the frontend or demo seed data.
- The local Flask SQLite database was empty at the time of the audit. MySQL
  migration execution was not tested because no MySQL client or server was
  available.
- The examination, room, seating, ticket, QR, and attendance schema does not
  mean those workflows are fully integrated with approved registration
  eligibility. See `architecture.md` and `setup-guide.md`.
