# EHSA — Exam Hall Seating Arrangement System

EHSA is a web application for organizing examination operations. It brings
administrator tools, student registration, hall and seating management, and
student seat information together in one project.

> **Project status:** Under active development. EHSA is not production-ready
> for real examination operations. Review the
> [deployment checklist](docs/DEPLOYMENT_CHECKLIST.md) and complete its
> release gates before using real student data.

## Features

- **Administrator workspace:** Manage examination operations, rooms, student
  records, registrations, notices, and reports.
- **Student registration:** Register and review student accounts, with
  approval and account-status checks.
- **Student imports:** Preview and validate CSV, XLS, XLSX, and text-based PDF
  tables before importing. Scanned/image-only PDFs are not supported.
- **Seating and hall tickets:** Configure examinations and halls, allocate
  seats, and provide student-specific seat information and printable hall
  tickets after seating has been published.
- **QR and attendance tools:** Verify hall-ticket references and record
  attendance through the available examination workflows.
- **Local demo data:** Generate fictional sample student records for testing;
  demo accounts are pending, inactive, and password-less until reviewed.

See the [final audit report](docs/FINAL_AUDIT_REPORT.md) for known limitations
and unfinished features.

## Technology

- **Frontend:** HTML, CSS, and vanilla JavaScript
- **Admin web server:** Node.js
- **Student registration API:** Python and Flask
- **Databases:** SQLite for local development; optional MySQL configuration
  for the Flask registration service

The Node and Flask services use separate data stores by default. See the
[architecture overview](docs/architecture.md) before configuring a shared or
production environment.

## Requirements

- Windows PowerShell
- Node.js **22.13 or later**
- Python **3.10 or later**

## Run locally

Open the project root as your folder in VS Code. Run the following commands
from that directory.

### 1. Install dependencies

```powershell
Copy-Item .env.example .env
python -m pip install -r backend\requirements.txt
npm.cmd install
```

`.env` is a local configuration file and should never be committed. The
included `.env.example` contains placeholders, not production credentials.

### 2. Initialize the local student-registration database

```powershell
$env:EHSA_SQLITE_PATH = "$PWD\backend\data\ehsa-domain.sqlite"
python scripts\setup_registration_db.py
Remove-Item Env:\EHSA_SQLITE_PATH
```

### 3. Start both services

Run each command in its own PowerShell terminal, from the project directory:

```powershell
npm.cmd run student-api
```

```powershell
npm.cmd start
```

Then open **http://localhost:3000/** in your browser. The Node service hosts
the application and communicates with the Flask API. Live Server is only for
previewing static frontend pages; use the Node service for authenticated
features.

### 4. Create the first administrator

If the local database does not already have a Main Admin, open an interactive
terminal and run:

```powershell
npm.cmd run admin:create
```

Follow the prompts and choose a unique password. There are no default
administrator credentials. Do not reuse a production password in a local demo.

For MySQL, SMS, and additional configuration, follow the
[setup guide](docs/setup-guide.md).

## Tests

Run the test suites from the project directory:

```powershell
npm.cmd test
python -m unittest discover -s backend\tests -v
```

The tests use local/isolated databases and do not verify a live MySQL server,
MSG91 delivery, or production deployment.

## Project layout

```text
./
├── backend/       Node.js server and Flask application
├── database/      Database schema and migrations
├── docs/          Setup, architecture, API, and deployment documentation
├── frontend/      HTML pages, stylesheets, scripts, and assets
├── reports/       Development and audit reports
└── scripts/       Database setup and fictional demo-data utilities
```

## Demo students

Demo-data scripts generate fictional records; they do not represent real
students. Preview counts before explicitly applying records to your configured
database:

```powershell
python scripts\seed_entc_sample_students.py
python scripts\seed_entc_sample_students.py --apply
```

To preview or explicitly apply the 240-record, all-branch demo set:

```powershell
python scripts\seed_all_branch_sample_students.py
python scripts\seed_all_branch_sample_students.py --apply
```

Sample accounts are pending, inactive, and password-less. Never use sample
data scripts against a production database.

## Security and privacy

- Never commit `.env` files, API keys, passwords, database files, backups, or
  real student records.
- Keep uploaded student documents and photos private; do not publish them in
  the repository.
- Use fictional demo records for screenshots and testing.
- The project `.gitignore` excludes local environments, databases, and
  uploads. Review staged files before every public push.
- Read the
  [deployment checklist](docs/DEPLOYMENT_CHECKLIST.md) before deploying.

## Documentation

- [Setup guide](docs/setup-guide.md)
- [Architecture overview](docs/architecture.md)
- [API documentation](docs/api-documentation.md)
- [Database design](docs/database-design.md)
- [Deployment checklist](docs/DEPLOYMENT_CHECKLIST.md)
- [Final audit and limitations](docs/FINAL_AUDIT_REPORT.md)
