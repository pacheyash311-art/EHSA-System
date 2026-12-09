# EHSA registration and approval setup

This adds student self-registration, administrator review, password-gated
registration status, approved-student login, and an MSG91 Flow SMS integration.
It preserves the existing Node.js administrator service and Flask student API.
Registration data is stored by Flask/SQLAlchemy; administrator authentication
and legacy student accounts remain in their existing SQLite database.

Published seat allocations, Student Portal examination listings, and hall
tickets use the existing Node SQLite seating-plan database; eligible student
records are read from Flask after approval and activation. Published seating
plans now support secure QR verification, manual attendance corrections, and
CSV attendance exports through the Admin portal. Published Admin notices are
available to authenticated Student Portal accounts.
Real MySQL, MSG91 delivery, and provider receipts require institution-managed
services and have not been verified by the automated local tests.

## Requirements

- Node.js 22.13 or later
- Python 3.10 or later
- For MySQL deployment: MySQL 8.0.29+ and an account permitted to create/alter
  tables in `ehsa_db`
- PowerShell from the project root

## Local development with SQLite

1. Copy the environment template and install the Flask dependencies:

   ```powershell
   Copy-Item .env.example .env
   python -m pip install -r backend\requirements.txt
   ```

2. Create the local registration database and the eight branch records:

   ```powershell
   $env:EHSA_SQLITE_PATH = "$PWD\backend\data\ehsa-domain.sqlite"
   python scripts\setup_registration_db.py
   Remove-Item Env:\EHSA_SQLITE_PATH
   ```

   The helper only creates the schema and branch list; it does not create
   students, credentials, or SMS configuration. `DATABASE_URL`, when set in
   `.env`, takes precedence over this SQLite override.

3. In the first terminal, start the Flask API:

   ```powershell
   npm.cmd run student-api
   ```

4. In a second terminal, start the website and administrator service:

   ```powershell
   npm.cmd start
   ```

5. Open `http://localhost:3000/`. Initialize the first Main Admin through the
   one-time interactive command if no Main Admin exists:

   ```powershell
   npm.cmd run admin:create
   ```

   The command asks for profile details and reads the password without echoing
   it. It does not create a default password. Older administrator databases are
   upgraded without deleting accounts; the oldest existing account is assigned
   Main Admin access. The first Node startup makes a protected
   `backend\data\ehsa.sqlite.pre-admin-roles.bak` backup before that upgrade.
   Retain it securely; it contains the prior Admin database.

6. Open `http://localhost:3000/pages/admin-login.html` to sign in. A new
   Co-Admin may request access at
   `http://localhost:3000/pages/admin-signup.html`. The request is saved as
   PENDING and cannot sign in until a Main Admin reviews it and selects module
   permissions in the Co-Admin management page. Signup asks for the staff ID,
   designation, official email, mobile number, and password. It uses the
   college name configured by the Main Admin and rejects duplicate Staff IDs
   and email addresses. The protected Admin pages must
   be served by Node on port 3000; if an Admin link is opened from Live Server
   on port 5500, the page redirects to the protected Node origin. Student
   sign-in opened from Live Server also redirects to Node; keep both the Node
   website and Flask student API running for authentication.

   `npm.cmd run admin:add` asks for the same staff details and creates a
   pending Co-Admin request through the interactive setup tool; it does not
   bypass approval.

   Admin email-based password recovery is not configured. The Forgot Password
   form reports this instead of claiming an email was sent. A Main Admin can
   securely reset an existing account from the project root with
   `npm.cmd run admin:reset`; password input is hidden and the command backs up
   the database before changing the selected account.

7. Registration-management pages require an approved administrator session.
   The student registration page is public. Students can check status using
   their roll number and registration password. Only approved, active student
   accounts can establish a student portal session.

Local test commands:

```powershell
npm.cmd test
python -m unittest discover -s backend\tests -v
```

The registration tests use a temporary SQLite database, local uploads, and a
mock SMS sender. They do not send SMS messages or use real student information.

## MySQL configuration

Create a least-privilege MySQL account for `ehsa_db`, then set `DATABASE_URL`
in the root `.env` file. URL-encode special characters in the password:

```text
DATABASE_URL=mysql+pymysql://ehsa_user:URL_ENCODED_PASSWORD@127.0.0.1:3306/ehsa_db
```

From the project root, run the schema and migrations in this order. The
commands use `cmd.exe` because PowerShell itself does not support MySQL's
`<` input-redirection syntax:

```powershell
& $env:ComSpec /c 'mysql -u root -p < database\schema.sql'
& $env:ComSpec /c 'mysql -u root -p < database\migrations\0001_normalize_student_branches.sql'
& $env:ComSpec /c 'mysql -u root -p < database\migrations\0002_student_registration_approval_sms.sql'
& $env:ComSpec /c 'mysql -u root -p < database\migrations\0003_student_import_batches.sql'
```

Use the account that has permission to create the database and apply schema
changes. The schema contains no real student data or passwords. To seed the
separate set of 240 fictional students after applying all four SQL files:

```powershell
python scripts\seed_demo_students.py --dry-run
python scripts\seed_demo_students.py
```

Admin Student Management accepts UTF-8 CSV and `.xls` / `.xlsx` files up to
5 MB. Uploads are parsed in memory and are not retained. Confirm the detected
column mapping, review and correct rows, then explicitly commit the import.
Imported records are created in the Flask SQLAlchemy database as PENDING and
INACTIVE with no password. To set up Portal access, a student must submit the
matching identity details and at least one supporting document through
registration; an administrator must verify the document and approve the
registration. Import history and error reports are available to authorized
admins. Local SQLite creates the history table on startup; MySQL requires
migration `0003`.

The demo seed records have no login passwords. Do not use the generated demo
records as real institutional enrolment data.

## MSG91 and Indian DLT setup

SMS is disabled until an institution configures its own MSG91 account. Before
enabling it:

1. Register the institution's sender/template with its applicable Indian
   telecom/DLT provider and obtain approval for the exact template text and
   required variables.
2. Create/configure an MSG91 Flow template that uses `VAR1` for the student
   name and `VAR2` for the student ID. Confirm the selected route, sender,
   template, and variable names with the institution's MSG91 account.
3. Put the credentials in the root `.env` file; never commit them:

   ```text
   MSG91_AUTH_KEY=...
   MSG91_TEMPLATE_ID=...
   SMS_WEBHOOK_SECRET=<long-random-secret>
   ```

   Generate a callback secret in PowerShell with:

   ```powershell
   python -c "import secrets; print(secrets.token_urlsafe(48))"
   ```

4. Configure a delivery callback that POSTs JSON to
   `https://<institution-host>/api/webhooks/msg91/delivery` and sends
   `Authorization: Bearer <SMS_WEBHOOK_SECRET>`. The accepted JSON contract is
   `{"request_id":"<MSG91 request id>","status":"DELIVRD"}`; terminal delivery
   failures such as `UNDELIV` are recorded as `Failed`. Confirm whether the
   institution's MSG91 callback configuration supports this authenticated
   request shape before enabling it. An institution-controlled relay may be
   needed if its provider callback cannot attach the bearer header.
5. Test against a provider sandbox/approved test destination first and check
   both the provider portal and EHSA's recorded provider message ID/status.

EHSA reports **Sent** only when the Flow API confirms acceptance and reports
**Delivered** only after an authenticated delivery receipt. Missing credentials
result in a recorded failure; ambiguous network/provider outcomes remain
pending and are not automatically resent. The retry action is explicit and
limited to retryable failures. Automated tests mock the provider and therefore
do not establish that an institution's DLT template, provider callback, or live
delivery is configured correctly.

## Operational security notes

- Keep `.env`, uploaded documents/photos, and database files out of source
  control. Production startup requires distinct strong `FLASK_SECRET_KEY` and
  `QR_SECRET_KEY` values; the application refuses to use development fallback
  secrets in production.
- Keep the same `QR_SECRET_KEY` available to the Node and Flask services.
  Published ticket tokens are stored as SHA-256 hashes plus AES-GCM ciphertext;
  changing the key makes previously issued encrypted QR payloads unavailable.
- Serve production traffic over HTTPS, set `FLASK_ENV=production` and
  `NODE_ENV=production`, and use a maintained reverse proxy.
- Keep uploaded registration documents outside the public frontend directory;
  they are retrieved through authenticated endpoints.
- Back up MySQL and uploads securely. Restrict database and provider-key access
  to the application service account.
