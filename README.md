<div align="center">

# EHSA

### Exam Hall Seating Arrangement System

**Making Exam Seating Simple, Fast & Organized.**

A web application for organizing examination administration, student
registration, hall management, and seating workflows.

</div>

---

> **Development status:** EHSA is under active development and is **not
> production-ready** for real examination operations or student information.
> Review the [deployment checklist](docs/DEPLOYMENT_CHECKLIST.md) and
> [final audit report](docs/FINAL_AUDIT_REPORT.md) before deployment.

## Contents

- [Project overview](#project-overview)
- [Key capabilities](#key-capabilities)
- [Technology](#technology)
- [Architecture](#architecture)
- [Getting started](#getting-started)
- [Tests](#tests)
- [Fictional demo data](#fictional-demo-data)
- [Project structure](#project-structure)
- [Security and privacy](#security-and-privacy)
- [Documentation](#documentation)
- [License](#license)

## Project overview

| Detail | Description |
| --- | --- |
| Project | EHSA — Exam Hall Seating Arrangement System |
| Type | Web application |
| Status | Under active development |
| Frontend | HTML, CSS, vanilla JavaScript |
| Backend | Node.js and Python (Flask) |
| Local databases | SQLite |
| Optional database | MySQL for the Flask registration service |

EHSA brings administrator workflows, student registration, examination halls,
seat allocation, and student seat information into one application. The
project aims to make examination workflows more structured and manageable.

## Key capabilities

| Area | Capabilities |
| --- | --- |
| **Administrator workspace** | Examination operations, rooms, student records, registrations, notices, and reports |
| **Student registration** | Registration review, approval workflows, and account-status checks |
| **Student data import** | CSV, XLS, XLSX, and text-based PDF preview and validation before import |
| **Seating and hall tickets** | Examination and hall setup, seat allocation, and student-specific hall tickets after seating is published |
| **QR and attendance** | Hall-ticket reference verification and attendance tools available in the application |
| **Development utilities** | Fictional sample student datasets for local development and testing |

Scanned or image-only PDFs are not supported. Some features are still in
development; see the [final audit report](docs/FINAL_AUDIT_REPORT.md) for
known limitations.

## Technology

| Layer | Technology |
| --- | --- |
| Frontend | HTML5, CSS3, vanilla JavaScript |
| Admin web server | Node.js |
| Student registration API | Python, Flask |
| Local data stores | SQLite |
| Optional registration database | MySQL |
| Development environment | Windows PowerShell, Visual Studio Code |

## Architecture

EHSA runs a Node.js web application and a separate Flask student-registration
API. Each service uses its own data store by default.

```mermaid
flowchart LR
    Browser[Admin and student browser]
    Node[Node.js web application]
    NodeDB[(Node SQLite database)]
    Flask[Flask student-registration API]
    FlaskDB[(SQLite by default<br/>MySQL optional)]

    Browser --> Node
    Node --> NodeDB
    Node --> Flask
    Flask --> FlaskDB
```

Configuring `DATABASE_URL` changes the Flask registration database; it does
not migrate Node administrator accounts. See the
[architecture overview](docs/architecture.md) before changing database
configuration.

## Getting started

### Prerequisites

- Windows with PowerShell
- Node.js **22.13 or later**
- Python **3.10 or later**
- Git

### 1. Clone the repository

```powershell
git clone https://github.com/pacheyash311-art/EHSA-System.git
Set-Location EHSA-System
```

You can also download the repository and open its root directory in Visual
Studio Code. Run the following commands from the project root.

### 2. Install dependencies

```powershell
Copy-Item .env.example .env
python -m pip install -r backend\requirements.txt
npm.cmd install
```

The `.env` file is local configuration and must not be committed. The
`.env.example` file contains placeholders, not production credentials.

### 3. Initialize the student-registration database

```powershell
$env:EHSA_SQLITE_PATH = "$PWD\backend\data\ehsa-domain.sqlite"
python scripts\setup_registration_db.py
Remove-Item Env:\EHSA_SQLITE_PATH
```

### 4. Start both services

Run each command in its own PowerShell terminal from the project root.

**Terminal 1 — Student registration API**

```powershell
npm.cmd run student-api
```

**Terminal 2 — EHSA web application**

```powershell
npm.cmd start
```

Open [http://localhost:3000/](http://localhost:3000/) in your browser. Use
the Node.js application server for authenticated features; VS Code Live Server
is only for static frontend previews.

### 5. Create the first administrator

If the local database does not already contain a Main Admin, run this command
in an interactive terminal:

```powershell
npm.cmd run admin:create
```

Follow the prompts to create an account with a unique password. EHSA does not
provide default administrator credentials. Do not reuse a production password
in a local demo.

For MySQL, SMS, and additional configuration, see the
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

Demo-data scripts generate fictional student records. Each script previews
records first; pass `--apply` only when you intend to add them to the
configured database.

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
- Do not publish real student records, photographs, or personal documents.
- Use fictional demo data for development and screenshots.
- Keep uploaded student documents, databases, and backups private.
- Review staged files before pushing changes to this public repository.
- Complete the [deployment checklist](docs/DEPLOYMENT_CHECKLIST.md) before
  using EHSA with real student information.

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

No license is currently specified for this repository. Public availability
does not by itself grant permission to reuse or redistribute the project.

---

<div align="center">

**EHSA — Making Exam Seating Simple, Fast & Organized.**

*Designed to bring structure and simplicity to examination management.*

</div>
