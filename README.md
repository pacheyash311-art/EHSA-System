# EHSA — Exam Hall Seating Arrangement System

EHSA is a web application for organizing examination operations. It brings
administrator workflows, student registration, hall management, seating
allocation, and student seat information together in one place.

> **Development status:** EHSA is under active development and is **not
> production-ready** for real examination operations or student data. Review
> the [deployment checklist](docs/DEPLOYMENT_CHECKLIST.md) and
> [final audit report](docs/FINAL_AUDIT_REPORT.md) before deployment.

## Contents

- [Features](#features)
- [Technology](#technology)
- [Run locally](#run-locally)
- [Tests](#tests)
- [Fictional demo data](#fictional-demo-data)
- [Project structure](#project-structure)
- [Security and privacy](#security-and-privacy)
- [Documentation](#documentation)
- [License](#license)

## Features

- **Administrator tools:** Manage examination operations, rooms, students,
  registrations, notices, and reports.
- **Student registration:** Review registrations and account status through
  administrator workflows.
- **Student imports:** Preview and validate CSV, XLS, XLSX, and text-based
  PDF tables before import. Scanned or image-only PDFs are not supported.
- **Examination and seating workflows:** Configure examinations and halls,
  allocate seats, and provide student-specific seat information and printable
  hall tickets after seating is published.
- **QR and attendance tools:** Verify hall-ticket references and record
  attendance through the available examination workflows.
- **Demo-data utilities:** Generate fictional sample student records for
  development and testing.

See the [final audit report](docs/FINAL_AUDIT_REPORT.md) for known limitations
and unfinished features.

## Technology

| Area | Technology |
| --- | --- |
| Frontend | HTML, CSS, vanilla JavaScript |
| Admin web server | Node.js |
| Student registration API | Python, Flask |
| Local databases | SQLite |
| Optional registration database | MySQL |

EHSA runs separate Node.js and Flask services. By default, each service uses
its own local SQLite database. Configuring `DATABASE_URL` changes the Flask
registration database; it does not migrate Node administrator accounts.
Read the [architecture overview](docs/architecture.md) before changing the
database setup.

## Run locally

### Requirements

- Windows with PowerShell
- Node.js **22.13 or later**
- Python **3.10 or later**
- Git (to clone the repository)

### 1. Clone the repository

```powershell
git clone https://github.com/pacheyash311-art/EHSA-System.git
Set-Location EHSA-System
```

You can also download the repository and open its root directory in VS Code.
Run the following commands from that directory.

### 2. Install dependencies

```powershell
Copy-Item .env.example .env
python -m pip install -r backend\requirements.txt
npm.cmd install
```

`.env` is for local configuration and must not be committed. The
`.env.example` file contains placeholders, not production credentials.

### 3. Initialize the student-registration database

```powershell
$env:EHSA_SQLITE_PATH = "$PWD\backend\data\ehsa-domain.sqlite"
python scripts\setup_registration_db.py
Remove-Item Env:\EHSA_SQLITE_PATH
```

### 4. Start the services

Start each service in a separate PowerShell terminal from the project root.

**Terminal 1 — Student registration API**

```powershell
npm.cmd run student-api
```

**Terminal 2 — EHSA web application**

```powershell
npm.cmd start
```

Open [http://localhost:3000/](http://localhost:3000/) in your browser. Use
the Node.js application server for authenticated features; Live Server is
only for static frontend previews.

### 5. Create the first administrator

If no Main Admin exists in the local database, run this command in an
interactive terminal:

```powershell
npm.cmd run admin:create
```

Follow the prompts to set up an account with a unique password. EHSA does not
provide default administrator credentials. Do not reuse a production password
in a local demo.

For MySQL, SMS, and other configuration details, see the
[setup guide](docs/setup-guide.md).

## Tests

Run both test suites from the project root:

```powershell
npm.cmd test
python -m unittest discover -s backend\tests -v
```

The tests use local or isolated databases. They do not verify live MySQL
migrations, MSG91 delivery, production deployment, or real-world examination
operations.

## Fictional demo data

The project includes scripts for generating fictional student records. Each
script previews its changes first; pass `--apply` only when you intend to add
the sample records to the configured database.

**Preview or add 30 fictional ENTC students:**

```powershell
python scripts\seed_entc_sample_students.py
python scripts\seed_entc_sample_students.py --apply
```

**Preview or add the 240-record, all-branch demo set:**

```powershell
python scripts\seed_all_branch_sample_students.py
python scripts\seed_all_branch_sample_students.py --apply
```

Demo accounts are pending, inactive, and password-less until reviewed. Never
run demo-data scripts against a production database.

## Project structure

```text
.
├── backend/       Node.js server, Flask application, and tests
├── database/      Database schema and migrations
├── docs/          Setup, architecture, API, and deployment documentation
├── frontend/      HTML pages, stylesheets, scripts, and assets
├── reports/       Development and audit reports
├── scripts/       Database setup and demo-data utilities
├── .env.example   Placeholder configuration
├── package.json   Node.js scripts and dependencies
└── requirements.txt
```

## Security and privacy

- Never commit `.env` files, API keys, passwords, database files, or backups.
- Do not publish real student records, photos, or personal documents.
- Use fictional demo data for development and screenshots.
- Keep uploaded student documents, database files, and backups private.
- Review staged files before pushing changes to this public repository.
- Complete the [deployment checklist](docs/DEPLOYMENT_CHECKLIST.md) before
  using the application with real student information.

## Documentation

| Document | Description |
| --- | --- |
| [Setup guide](docs/setup-guide.md) | Installation and configuration |
| [Architecture overview](docs/architecture.md) | Services and data boundaries |
| [API documentation](docs/api-documentation.md) | Backend API reference |
| [Database design](docs/database-design.md) | Database structure |
| [Deployment checklist](docs/DEPLOYMENT_CHECKLIST.md) | Deployment requirements and release checks |
| [Final audit report](docs/FINAL_AUDIT_REPORT.md) | Known limitations and unfinished features |

## License

No license is currently specified for this repository. Do not assume that
public availability grants permission to reuse or redistribute the project.
