# EHSA Architecture

EHSA is a browser-based examination management application with a static
HTML/CSS/vanilla JavaScript frontend and two backend services.

- `frontend/` contains the public site, Admin and student pages, shared
  components, and browser-side demonstration modules.
- `backend/server.js` serves the website, provides Admin authentication and
  authorization, and stores Admin accounts/sessions plus legacy examination
  operations data in `backend/data/ehsa.sqlite`.
- `backend/app/` is the Flask application for student registration, document
  review, registration approval, SMS records, and Admin student APIs. It uses
  SQLAlchemy with `DATABASE_URL`, or a local SQLite database by default.
- `backend/routes/` and `backend/controllers/` contain the legacy Flask
  student authentication API, which reads the Node/SQLite student accounts.
- `database/` contains the MySQL schema and migrations for the Flask
  registration database. They do not migrate Node Admin accounts.
- `scripts/` contains database setup and demo-data utilities.

## Data boundaries and limitations

The default setup uses separate Node/legacy SQLite and Flask/SQLAlchemy
databases. Setting `DATABASE_URL` changes the Flask registration database;
Admin accounts remain in the Node SQLite database. Student migration and
authentication across these stores are not currently unified.

The Node service owns examination, room, seating, hall-ticket, QR-verification,
and attendance records. When its examination table is empty, the service
creates one editable, unscheduled Draft exam; it does not invent an exam date
or create hall records. A real schedule and configured halls are required
before the Admin can publish seating and issue student admit cards. The
home-page lookup requires an authenticated student session, limits the
requested roll number to that student's own account, and verifies DOB through
Flask. It can include that student's uploaded profile photo but never returns
DOB. Demo student records are not institutional data and must be reviewed
and activated before they can be seated. See `setup-guide.md` for local
startup and database setup.

Authentication, authorization, validation, and data integrity must be enforced
by the relevant backend; browser-side checks are only for usability.
