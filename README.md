# EHSA — Exam Hall Seating Arrangement System

EHSA is a browser-based examination management project with a static
HTML/CSS/JavaScript frontend, a Node.js Admin service, and a Flask student
registration API.

## Local development

Requirements: Node.js 22.13+ and Python 3.10+.

### Open the project in VS Code

Open the `EHSA SYSTEM` directory as the VS Code workspace root. The homepage
is `frontend\index.html`, and the project's `.vscode\settings.json` points
Live Server at `/frontend`. Opening this directory as the workspace root is
recommended, especially if the project is moved elsewhere.

Live Server is only a static frontend preview. For the complete application,
start the Flask API and Node website in separate terminals as shown below,
then open `http://localhost:3000/`.

```powershell
Copy-Item .env.example .env
python -m pip install -r backend\requirements.txt
npm.cmd install
```

Initialize the local Flask registration database before starting it:

```powershell
$env:EHSA_SQLITE_PATH = "$PWD\backend\data\ehsa-domain.sqlite"
python scripts\setup_registration_db.py
Remove-Item Env:\EHSA_SQLITE_PATH
```

Start the services in separate terminals from the project root:

```powershell
npm.cmd run student-api
npm.cmd start
```

Open `http://localhost:3000/`. If no Main Admin exists, run
`npm.cmd run admin:create` from an interactive terminal and follow the
prompts. Never use a default or shared production password.

If an administrator forgets their password, run `npm.cmd run admin:reset`
from an interactive PowerShell terminal at the project root. Enter the
existing account email and new password twice; password input is masked and
must be at least 8 characters. Before updating, the command creates a
timestamped SQLite backup beside the Admin database. It changes only the
selected account's password hash; it does not create accounts, change roles
or permissions, or revoke existing sessions. Keep the backup protected
because it contains the full database.

See [the setup guide](docs/setup-guide.md) for MySQL setup, signup and
approval flows, and SMS configuration. The backend services use separate
databases by default; see [the architecture overview](docs/architecture.md).
Student records can be imported from mapped CSV, XLS, and XLSX files in Admin
Student Management. Imports are previewed, duplicate-checked, and kept pending
with inactive password-less accounts until secure registration and review.

The Node service creates a single editable “Sessional Exam 1” (FF, 10 marks,
10:00 AM–12:00 PM, semester 3, all branches) when the examination database has
no exams. It is an unscheduled Draft; an Admin must enter the actual date and
configure real halls before publishing or allocating seats. Existing
examinations are not duplicated. Before an existing database is upgraded or
seeded, startup creates a timestamped backup beside the Node SQLite file.
Published allocations support Roll Number + DOB-verified admit cards, uploaded
student photos when available, opaque QR verification references, print/Save
as PDF, and direct PDF downloads. Reports include a downloadable PDF summary.
The admit card uses the configured college name; no official college logo
asset is currently configured.

The Student Management import flow accepts CSV, XLS, XLSX, and text-based
PDF tables. Scanned/image-only PDFs require OCR and are not supported. PDF
tables may use `STUDENT` as the full-name heading; branch section headings and
the final note are ignored. PDF rows labeled `CSE-DS` map to the configured
`DS` branch. Preview still validates the full student schema, so files missing
required fields must be completed before import. To add 30 fictional ENTC
sample students to the configured database, preview the generator first with
`python scripts\seed_entc_sample_students.py`, then explicitly apply it with
`python scripts\seed_entc_sample_students.py --apply`. The generated accounts
are pending, inactive, and password-less.

To add the complete 240-student fictional demo set (30 per configured branch),
use `python scripts\seed_all_branch_sample_students.py` to preview counts, then
`python scripts\seed_all_branch_sample_students.py --apply` to insert missing
records. The seeder checks student IDs, roll numbers, emails, and usernames
before writing; matching existing demo records are left unchanged. Demo emails
use the reserved `.example` domain. Demo rows remain pending, inactive, and
password-less. They require Admin review and activation before they are
eligible for seating. The home-page Roll Number + DOB lookup requires the
student to sign in first and only returns that signed-in student's details.
An admit card is available only after a real exam is scheduled, halls are
configured, and seating is published.

## Tests

```powershell
npm.cmd test
python -m unittest discover -s backend\tests -v
```

See [the final audit](docs/FINAL_AUDIT_REPORT.md) and
[deployment checklist](docs/DEPLOYMENT_CHECKLIST.md) for verified limitations
and release gates.