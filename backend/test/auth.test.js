"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { DatabaseSync } = require("node:sqlite");
const QRCode = require("qrcode");
const {
  decryptQrToken,
  encryptQrToken,
  hashQrToken,
  openDatabase
} = require("../database");
const { hashPassword } = require("../auth-crypto");
const { createAuthServer } = require("../server");

test("admin authentication requires an account and protects admin pages", async function (t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "ehsa-auth-"));
  const databasePath = path.join(directory, "auth.sqlite");
  const database = openDatabase(databasePath);
  const password = "test-only-password-123";
  const passwordHash = await hashPassword(password);
  database.prepare(`
    INSERT INTO admins (email, password_hash, created_at, role, status)
    VALUES (?, ?, ?, 'MAIN_ADMIN', 'ACTIVE')
  `).run("admin@example.test", passwordHash, new Date().toISOString());
  database.close();

  const server = createAuthServer({ dbPath: databasePath });
  t.after(async function () {
    await new Promise(function (resolve) { server.close(resolve); });
    fs.rmSync(directory, { recursive: true, force: true });
  });
  await server.authReady;
  await new Promise(function (resolve) { server.listen(0, "127.0.0.1", resolve); });
  const address = server.address();
  const baseUrl = "http://127.0.0.1:" + address.port;
  const originHeaders = { Origin: baseUrl, "Content-Type": "application/json" };

  const health = await fetch(baseUrl + "/api/health");
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: "ok", checks: { database: "ok" } });
  const adminLoginPage = await fetch(baseUrl + "/pages/admin-login.html");
  assert.equal(adminLoginPage.status, 200);
  const adminLoginHtml = await adminLoginPage.text();
  assert.match(adminLoginHtml, /href="\.\.\/index\.html"/);
  assert.match(adminLoginHtml, /href="admin-signup\.html"/);
  assert.match(adminLoginHtml, /data-admin-forgot-open/);
  assert.match(adminLoginHtml, /Back to Home/);
  assert.match(adminLoginHtml, /© 2026 All Rights Reserved\./);
  assert.equal((adminLoginHtml.match(/id="admin-login-message"/g) || []).length, 1);
  assert.doesNotMatch(adminLoginHtml, /admin-server-status|npm\.cmd run admin:create|student-security-note/);
  assert.doesNotMatch(adminLoginHtml, /Open EHSA at http:\/\/localhost:3000.*file:\/\/ page cannot sign in/);
  const loginScript = fs.readFileSync(
    path.join(__dirname, "..", "..", "frontend", "js", "admin-login.js"),
    "utf8"
  );
  assert.match(loginScript, /window\.location\.protocol === "file:"/);
  assert.match(loginScript, /http:\/\/127\.0\.0\.1:3000/);
  assert.match(loginScript, /api\/health/);
  assert.match(loginScript, /window\.location\.replace\(localLoginDestination\(\)\)/);
  assert.doesNotMatch(loginScript, /mode:\s*"no-cors"/);
  assert.match(fs.readFileSync(
    path.join(__dirname, "..", "..", "frontend", "css", "admin-login.css"),
    "utf8"
  ), /@media \(max-width: 640px\)/);
  const serviceProbe = await fetch(baseUrl + "/api/admin/auth/session");
  assert.equal(serviceProbe.status, 401);

  const protectedPage = await fetch(baseUrl + "/pages/students.html", { redirect: "manual" });
  assert.equal(protectedPage.status, 302);
  assert.equal(protectedPage.headers.get("location"), "/pages/admin-login.html?next=%2Fpages%2Fstudents.html");

  const protectedRegistrations = await fetch(baseUrl + "/pages/registrations.html", { redirect: "manual" });
  assert.equal(protectedRegistrations.status, 302);
  assert.equal(
    protectedRegistrations.headers.get("location"),
    "/pages/admin-login.html?next=%2Fpages%2Fregistrations.html"
  );
  const protectedDashboard = await fetch(baseUrl + "/pages/admin-dashboard.html", { redirect: "manual" });
  assert.equal(protectedDashboard.status, 302);
  assert.equal(
    protectedDashboard.headers.get("location"),
    "/pages/admin-login.html?next=%2Fpages%2Fadmin-dashboard.html"
  );
  const protectedLegacyAdminPage = await fetch(baseUrl + "/pages/admin-halls.html", { redirect: "manual" });
  assert.equal(protectedLegacyAdminPage.status, 302);
  assert.equal(
    protectedLegacyAdminPage.headers.get("location"),
    "/pages/admin-login.html?next=%2Fpages%2Fadmin-halls.html"
  );
  const publicRegistration = await fetch(baseUrl + "/pages/student-register.html");
  assert.equal(publicRegistration.status, 200);
  assert.match(await publicRegistration.text(), /Create your student account/);
  const publicStatus = await fetch(baseUrl + "/pages/student-registration-status.html");
  assert.equal(publicStatus.status, 200);
  const publicAdminSignup = await fetch(baseUrl + "/pages/admin-signup.html");
  assert.equal(publicAdminSignup.status, 200);
  const publicAdminSignupHtml = await publicAdminSignup.text();
  assert.match(publicAdminSignupHtml, /Request admin access/);
  assert.match(publicAdminSignupHtml, /name="staffId"/);
  assert.match(publicAdminSignupHtml, /name="designation"/);
  assert.doesNotMatch(publicAdminSignupHtml, /name="collegeName"/);

  const invalidLogin = await fetch(baseUrl + "/api/admin/auth/login", {
    method: "POST",
    headers: originHeaders,
    body: JSON.stringify({ email: "admin@example.test", password: "incorrect-password" })
  });
  assert.equal(invalidLogin.status, 401);
  assert.deepEqual(await invalidLogin.json(), {
    code: "INVALID_CREDENTIALS",
    message: "Invalid email or password."
  });

  const malformedEmail = await fetch(baseUrl + "/api/admin/auth/login", {
    method: "POST",
    headers: originHeaders,
    body: JSON.stringify({ email: "not-an-email", password: "incorrect-password" })
  });
  assert.equal(malformedEmail.status, 401);
  assert.equal((await malformedEmail.json()).message, "Invalid email or password.");

  const unsafeDestinationLogin = await fetch(baseUrl + "/api/admin/auth/login", {
    method: "POST",
    headers: originHeaders,
    body: JSON.stringify({
      email: "admin@example.test",
      password: password,
      returnTo: "https://attacker.example/"
    })
  });
  assert.equal(unsafeDestinationLogin.status, 200);
  assert.deepEqual(await unsafeDestinationLogin.json(), { redirectTo: "/pages/admin-dashboard.html" });

  const login = await fetch(baseUrl + "/api/admin/auth/login", {
    method: "POST",
    headers: originHeaders,
    body: JSON.stringify({
      email: "admin@example.test",
      password: password,
      returnTo: "/pages/exams.html"
    })
  });
  assert.equal(login.status, 200);
  assert.deepEqual(await login.json(), { redirectTo: "/pages/exams.html" });
  const setCookie = login.headers.get("set-cookie");
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Strict/);
  const cookie = setCookie.split(";")[0];

  const persistedSession = await fetch(baseUrl + "/api/admin/auth/session", {
    headers: { Cookie: cookie }
  });
  assert.equal(persistedSession.status, 200);
  assert.equal((await persistedSession.json()).role, "MAIN_ADMIN");
  const admittedPage = await fetch(baseUrl + "/pages/students.html", {
    headers: { Cookie: cookie }
  });
  assert.equal(admittedPage.status, 200);
  assert.match(admittedPage.headers.get("content-type"), /text\/html/);
  const admittedRegistrations = await fetch(baseUrl + "/pages/registrations.html", {
    headers: { Cookie: cookie }
  });
  assert.equal(admittedRegistrations.status, 200);
  assert.match(await admittedRegistrations.text(), /Registration review/);
  const admittedDashboard = await fetch(baseUrl + "/pages/admin-dashboard.html", {
    headers: { Cookie: cookie }
  });
  assert.equal(admittedDashboard.status, 200);
  assert.match(await admittedDashboard.text(), /Database statistics/);
  const admittedLegacyAdminPage = await fetch(baseUrl + "/pages/admin-halls.html", {
    headers: { Cookie: cookie }
  });
  assert.equal(admittedLegacyAdminPage.status, 200);
  const admittedCoAdminManagement = await fetch(baseUrl + "/pages/co-admins.html", {
    headers: { Cookie: cookie }
  });
  assert.equal(admittedCoAdminManagement.status, 200);

  const logout = await fetch(baseUrl + "/api/admin/auth/logout", {
    method: "POST",
    headers: Object.assign({}, originHeaders, { Cookie: cookie })
  });
  assert.equal(logout.status, 204);
  const refreshedSession = await fetch(baseUrl + "/api/admin/auth/session", {
    headers: { Cookie: cookie }
  });
  assert.equal(refreshedSession.status, 401);

  const deniedAfterLogout = await fetch(baseUrl + "/pages/students.html", {
    headers: { Cookie: cookie },
    redirect: "manual"
  });
  assert.equal(deniedAfterLogout.status, 302);
});

test("a fresh database has no default admin credentials", async function (t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "ehsa-empty-auth-"));
  const databasePath = path.join(directory, "auth.sqlite");
  const server = createAuthServer({ dbPath: databasePath });
  t.after(async function () {
    await new Promise(function (resolve) { server.close(resolve); });
    fs.rmSync(directory, { recursive: true, force: true });
  });
  await server.authReady;
  await new Promise(function (resolve) { server.listen(0, "127.0.0.1", resolve); });
  const baseUrl = "http://127.0.0.1:" + server.address().port;

  const response = await fetch(baseUrl + "/api/admin/auth/login", {
    method: "POST",
    headers: { Origin: baseUrl, "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@example.test", password: "some-password" })
  });
  assert.equal(response.status, 401);
});

test("the first server start creates one editable default exam without duplicating it", async function (t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "ehsa-first-exam-"));
  const databasePath = path.join(directory, "auth.sqlite");
  let server = createAuthServer({ dbPath: databasePath, autoCreateFirstExam: true });
  let isListening = false;
  t.after(async function () {
    if (server && isListening) {
      await new Promise(function (resolve) { server.close(resolve); });
    }
    fs.rmSync(directory, { recursive: true, force: true });
  });
  await server.authReady;
  await new Promise(function (resolve) {
    server.listen(0, "127.0.0.1", function () {
      isListening = true;
      resolve();
    });
  });

  let database = openDatabase(databasePath);
  const exam = database.prepare("SELECT * FROM examinations").get();
  assert.match(exam.exam_id, /^EX-[A-F0-9-]{36}$/);
  assert.equal(exam.name, "Sessional Exam 1");
  assert.equal(exam.subject, "FF");
  assert.equal(exam.max_marks, 10);
  assert.equal(exam.exam_date, "");
  assert.equal(exam.start_time, "10:00");
  assert.equal(exam.end_time, "12:00");
  assert.equal(exam.branch, "All");
  assert.equal(exam.semester, "3");
  assert.equal(exam.status, "Draft");
  assert.equal(database.prepare("SELECT COUNT(*) AS count FROM examinations").get().count, 1);
  database.close();
  await new Promise(function (resolve) { server.close(resolve); });
  server = null;
  isListening = false;

  server = createAuthServer({ dbPath: databasePath, autoCreateFirstExam: true });
  await server.authReady;
  await new Promise(function (resolve) {
    server.listen(0, "127.0.0.1", function () {
      isListening = true;
      resolve();
    });
  });
  database = openDatabase(databasePath);
  assert.equal(database.prepare("SELECT COUNT(*) AS count FROM examinations").get().count, 1);
  database.close();
});

test("legacy admin accounts migrate without losing active access", function (t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "ehsa-legacy-auth-"));
  const databasePath = path.join(directory, "auth.sqlite");
  const legacyDatabase = new DatabaseSync(databasePath);
  legacyDatabase.exec(`
    CREATE TABLE admins (
      id INTEGER PRIMARY KEY,
      email TEXT NOT NULL COLLATE NOCASE UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      disabled_at TEXT
    );
    INSERT INTO admins (email, password_hash, created_at)
    VALUES ('main@example.test', 'legacy-hash-1', '2025-01-01');
    INSERT INTO admins (email, password_hash, created_at)
    VALUES ('staff@example.test', 'legacy-hash-2', '2025-01-02');
  `);
  legacyDatabase.close();
  t.after(function () { fs.rmSync(directory, { recursive: true, force: true }); });

  const migrated = openDatabase(databasePath);
  assert.equal(fs.existsSync(databasePath + ".pre-admin-roles.bak"), true);
  const admins = migrated.prepare(
    "SELECT email, status, role, permissions FROM admins ORDER BY id"
  ).all();
  assert.equal(admins[0].status, "ACTIVE");
  assert.equal(admins[0].role, "MAIN_ADMIN");
  assert.deepEqual(JSON.parse(admins[0].permissions), []);
  assert.equal(admins[1].status, "ACTIVE");
  assert.equal(admins[1].role, "CO_ADMIN");
  assert.deepEqual(JSON.parse(admins[1].permissions), [
    "students",
    "registrations",
    "exams",
    "rooms",
    "seating",
    "invigilators",
    "reports"
  ]);
  migrated.close();
});

test("exam schema changes create a database backup before migration", function (t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "ehsa-exam-backup-"));
  const databasePath = path.join(directory, "auth.sqlite");
  const legacyDatabase = new DatabaseSync(databasePath);
  legacyDatabase.exec(`
    CREATE TABLE examinations (
      exam_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      subject TEXT NOT NULL,
      subject_code TEXT,
      exam_date TEXT NOT NULL,
      reporting_time TEXT,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      branch TEXT NOT NULL,
      semester TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Scheduled',
      seating_published INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      seating_mode TEXT NOT NULL DEFAULT 'PAIRED'
    );
    INSERT INTO examinations (
      exam_id, name, subject, exam_date, start_time, end_time,
      branch, semester, created_at
    ) VALUES ('EX-KEEP', 'Existing exam', 'FF', '2099-12-01',
      '10:00', '12:00', 'CSE', '3', '2026-01-01');
  `);
  legacyDatabase.close();
  t.after(function () { fs.rmSync(directory, { recursive: true, force: true }); });

  const migrated = openDatabase(databasePath);
  const backups = fs.readdirSync(directory).filter(function (name) {
    return name.includes(".before-portal-upgrade-") && name.endsWith(".bak");
  });
  assert.equal(backups.length, 1);
  const backup = new DatabaseSync(path.join(directory, backups[0]));
  const backupColumns = backup.prepare("PRAGMA table_info(examinations)").all();
  assert.equal(backupColumns.some(function (column) { return column.name === "max_marks"; }), false);
  assert.equal(backup.prepare("SELECT name FROM examinations WHERE exam_id='EX-KEEP'").get().name, "Existing exam");
  backup.close();
  assert.equal(migrated.prepare("SELECT max_marks FROM examinations WHERE exam_id='EX-KEEP'").get().max_marks, 10);
  migrated.close();
});

test("admin login rejects cross-origin requests", async function (t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "ehsa-origin-"));
  const databasePath = path.join(directory, "auth.sqlite");
  const server = createAuthServer({ dbPath: databasePath });
  t.after(async function () {
    await new Promise(function (resolve) { server.close(resolve); });
    fs.rmSync(directory, { recursive: true, force: true });
  });
  await server.authReady;
  await new Promise(function (resolve) { server.listen(0, "127.0.0.1", resolve); });
  const baseUrl = "http://127.0.0.1:" + server.address().port;

  const crossOrigin = await fetch(baseUrl + "/api/admin/auth/login", {
    method: "POST",
    headers: { Origin: "https://attacker.example", "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@example.test", password: "no-password" })
  });
  assert.equal(crossOrigin.status, 403);
});

test("Co-Admin signup rejects short passwords and accepts eight characters", async function (t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "ehsa-signup-password-"));
  const databasePath = path.join(directory, "auth.sqlite");
  const database = openDatabase(databasePath);
  database.prepare(`
    INSERT INTO admins (
      email, password_hash, created_at, full_name, college_name, role, status
    ) VALUES (?, ?, ?, ?, ?, 'MAIN_ADMIN', 'ACTIVE')
  `).run(
    "main@example.test",
    await hashPassword("main-admin-test-password"),
    new Date().toISOString(),
    "Main Admin",
    "Example Engineering College"
  );
  database.close();

  const server = createAuthServer({ dbPath: databasePath });
  t.after(async function () {
    await new Promise(function (resolve) { server.close(resolve); });
    fs.rmSync(directory, { recursive: true, force: true });
  });
  await server.authReady;
  await new Promise(function (resolve) { server.listen(0, "127.0.0.1", resolve); });
  const baseUrl = "http://127.0.0.1:" + server.address().port;
  const headers = { Origin: baseUrl, "Content-Type": "application/json" };
  const signup = {
    fullName: "Jordan Lee",
    staffId: "EMP-1042",
    designation: "Exam Coordinator",
    email: "jordan@example.test",
    mobileNumber: "+91 98765 43210",
    password: "short",
    confirmPassword: "short"
  };

  const shortPassword = await fetch(baseUrl + "/api/admin/auth/signup", {
    method: "POST",
    headers: headers,
    body: JSON.stringify(signup)
  });
  assert.equal(shortPassword.status, 400);

  signup.password = "pass1234";
  signup.confirmPassword = "pass1234";
  const minimumLength = await fetch(baseUrl + "/api/admin/auth/signup", {
    method: "POST",
    headers: headers,
    body: JSON.stringify(signup)
  });
  assert.equal(minimumLength.status, 201);
  assert.equal((await minimumLength.json()).status, "PENDING");
});

test("Co-Admin signup remains pending and cannot sign in", async function (t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "ehsa-signup-"));
  const databasePath = path.join(directory, "auth.sqlite");
  const setupDatabase = openDatabase(databasePath);
  setupDatabase.prepare(`
    INSERT INTO admins (
      email, password_hash, created_at, full_name, college_name, role, status
    ) VALUES (?, ?, ?, ?, ?, 'MAIN_ADMIN', 'ACTIVE')
  `).run(
    "main@example.test",
    await hashPassword("main-admin-test-password"),
    new Date().toISOString(),
    "Main Admin",
    "Example Engineering College"
  );
  setupDatabase.close();

  const server = createAuthServer({ dbPath: databasePath });
  t.after(async function () {
    await new Promise(function (resolve) { server.close(resolve); });
    fs.rmSync(directory, { recursive: true, force: true });
  });
  await server.authReady;
  await new Promise(function (resolve) { server.listen(0, "127.0.0.1", resolve); });
  const baseUrl = "http://127.0.0.1:" + server.address().port;
  const headers = { Origin: baseUrl, "Content-Type": "application/json" };
  const signup = {
    fullName: "Jordan Lee",
    staffId: "EMP-1042",
    designation: "Exam Coordinator",
    email: "jordan@example.test",
    mobileNumber: "+91 98765 43210",
    password: "pass1234",
    confirmPassword: "pass1234",
    collegeName: "Untrusted College Name",
    role: "MAIN_ADMIN"
  };

  const mismatch = await fetch(baseUrl + "/api/admin/auth/signup", {
    method: "POST",
    headers: headers,
    body: JSON.stringify(Object.assign({}, signup, { confirmPassword: "different" }))
  });
  assert.equal(mismatch.status, 400);

  const response = await fetch(baseUrl + "/api/admin/auth/signup", {
    method: "POST",
    headers: headers,
    body: JSON.stringify(signup)
  });
  assert.equal(response.status, 201);
  assert.equal((await response.json()).status, "PENDING");

  const database = openDatabase(databasePath);
  const created = database.prepare(`
    SELECT full_name, staff_id, designation, college_name, status, role,
      password_hash, permissions
    FROM admins WHERE email = ?
  `).get(signup.email);
  assert.equal(created.full_name, signup.fullName);
  assert.equal(created.staff_id, signup.staffId);
  assert.equal(created.designation, signup.designation);
  assert.equal(created.college_name, "Example Engineering College");
  assert.equal(created.status, "PENDING");
  assert.equal(created.role, "CO_ADMIN");
  assert.equal(created.permissions, "[]");
  assert.notEqual(created.password_hash, signup.password);
  assert.equal(
    database.prepare("SELECT action FROM admin_audit_log WHERE target_admin_id = ?").get(
      database.prepare("SELECT id FROM admins WHERE email = ?").get(signup.email).id
    ).action,
    "CO_ADMIN_SIGNUP_SUBMITTED"
  );
  database.close();

  const login = await fetch(baseUrl + "/api/admin/auth/login", {
    method: "POST",
    headers: headers,
    body: JSON.stringify({ email: signup.email, password: signup.password })
  });
  assert.equal(login.status, 403);
  assert.deepEqual(await login.json(), {
    code: "ADMIN_PENDING",
    message: "Your administrator account is awaiting approval."
  });

  const duplicateEmail = await fetch(baseUrl + "/api/admin/auth/signup", {
    method: "POST",
    headers: headers,
    body: JSON.stringify(signup)
  });
  assert.equal(duplicateEmail.status, 409);

  const duplicateStaffId = await fetch(baseUrl + "/api/admin/auth/signup", {
    method: "POST",
    headers: headers,
    body: JSON.stringify(Object.assign({}, signup, {
      staffId: "emp-1042",
      email: "another@example.test"
    }))
  });
  assert.equal(duplicateStaffId.status, 409);

  const invalidDesignation = await fetch(baseUrl + "/api/admin/auth/signup", {
    method: "POST",
    headers: headers,
    body: JSON.stringify(Object.assign({}, signup, {
      staffId: "EMP-1043",
      email: "invalid-designation@example.test",
      designation: "Main Admin"
    }))
  });
  assert.equal(invalidDesignation.status, 400);
});

test("Main Admin approval grants only selected Co-Admin modules", async function (t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "ehsa-co-admin-"));
  const databasePath = path.join(directory, "auth.sqlite");
  const database = openDatabase(databasePath);
  const mainPassword = "main-admin-test-password";
  database.prepare(`
    INSERT INTO admins (
      email, password_hash, created_at, full_name, college_name, role, status
    ) VALUES (?, ?, ?, ?, ?, 'MAIN_ADMIN', 'ACTIVE')
  `).run(
    "main@example.test",
    await hashPassword(mainPassword),
    new Date().toISOString(),
    "Main Admin",
    "Example Engineering College"
  );
  database.close();

  const server = createAuthServer({ dbPath: databasePath });
  t.after(async function () {
    await new Promise(function (resolve) { server.close(resolve); });
    fs.rmSync(directory, { recursive: true, force: true });
  });
  await server.authReady;
  await new Promise(function (resolve) { server.listen(0, "127.0.0.1", resolve); });
  const baseUrl = "http://127.0.0.1:" + server.address().port;
  const originHeaders = { Origin: baseUrl, "Content-Type": "application/json" };
  const signup = await fetch(baseUrl + "/api/admin/auth/signup", {
    method: "POST",
    headers: originHeaders,
    body: JSON.stringify({
      fullName: "Casey Admin",
      staffId: "EMP-2001",
      designation: "Faculty",
      email: "casey@example.test",
      mobileNumber: "9876543210",
      password: "casey-password",
      confirmPassword: "casey-password"
    })
  });
  assert.equal(signup.status, 201);

  const pendingLogin = await fetch(baseUrl + "/api/admin/auth/login", {
    method: "POST",
    headers: originHeaders,
    body: JSON.stringify({ email: "casey@example.test", password: "casey-password" })
  });
  assert.equal(pendingLogin.status, 403);
  assert.equal((await pendingLogin.json()).message, "Your administrator account is awaiting approval.");

  const mainLogin = await fetch(baseUrl + "/api/admin/auth/login", {
    method: "POST",
    headers: originHeaders,
    body: JSON.stringify({ email: "main@example.test", password: mainPassword })
  });
  assert.equal(mainLogin.status, 200);
  const mainCookie = mainLogin.headers.get("set-cookie").split(";")[0];
  const list = await fetch(baseUrl + "/api/admin/co-admins", {
    headers: { Cookie: mainCookie }
  });
  assert.equal(list.status, 200);
  const coAdmin = (await list.json()).items[0];
  assert.equal(coAdmin.staffId, "EMP-2001");
  assert.equal(coAdmin.designation, "Faculty");
  const coAdminId = coAdmin.id;

  const approval = await fetch(baseUrl + "/api/admin/co-admins/" + coAdminId, {
    method: "PATCH",
    headers: Object.assign({}, originHeaders, { Cookie: mainCookie }),
    body: JSON.stringify({ action: "APPROVE", permissions: ["students"] })
  });
  assert.equal(approval.status, 200);
  assert.deepEqual((await approval.json()).permissions, ["students"]);

  const coAdminLogin = await fetch(baseUrl + "/api/admin/auth/login", {
    method: "POST",
    headers: originHeaders,
    body: JSON.stringify({ email: "casey@example.test", password: "casey-password" })
  });
  assert.equal(coAdminLogin.status, 200);
  const coAdminCookie = coAdminLogin.headers.get("set-cookie").split(";")[0];
  const allowedPage = await fetch(baseUrl + "/pages/students.html", {
    headers: { Cookie: coAdminCookie }
  });
  assert.equal(allowedPage.status, 200);
  const deniedPage = await fetch(baseUrl + "/pages/registrations.html", {
    headers: { Cookie: coAdminCookie }
  });
  assert.equal(deniedPage.status, 403);
  const deniedLegacyAdminPage = await fetch(baseUrl + "/pages/admin-exams.html", {
    headers: { Cookie: coAdminCookie }
  });
  assert.equal(deniedLegacyAdminPage.status, 403);
  const deniedApi = await fetch(baseUrl + "/api/admin/registrations/stats", {
    headers: { Cookie: coAdminCookie }
  });
  assert.equal(deniedApi.status, 403);
  const deniedCoAdminManagement = await fetch(baseUrl + "/pages/co-admins.html", {
    headers: { Cookie: coAdminCookie }
  });
  assert.equal(deniedCoAdminManagement.status, 403);
});

test("dashboard statistics combine Flask totals with persisted Node records", async function (t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "ehsa-dashboard-"));
  const databasePath = path.join(directory, "auth.sqlite");
  const database = openDatabase(databasePath);
  const password = "dashboard-admin-password";
  database.prepare(`
    INSERT INTO admins (email, password_hash, created_at, role, status)
    VALUES (?, ?, ?, 'MAIN_ADMIN', 'ACTIVE')
  `).run("dashboard@example.test", await hashPassword(password), new Date().toISOString());
  database.prepare(`
    INSERT INTO examinations (
      exam_id, name, subject, exam_date, start_time, end_time,
      branch, semester, created_at
    ) VALUES ('EX-1', 'Exam 1', 'Subject 1', '2026-06-01', '09:00', '12:00',
      'Computer Science', '1', '2026-01-01')
  `).run();
  database.prepare(`
    INSERT INTO rooms (room_id, building, floor, rows, columns, capacity, created_at)
    VALUES ('A-101', 'Main Block', '1', 4, 5, 20, '2026-01-01')
  `).run();
  database.close();

  const upstream = http.createServer(function (request, response) {
    response.setHeader("Content-Type", "application/json");
    if (request.url.startsWith("/api/admin/")) {
      const cookie = request.headers.cookie || "";
      if (!/(^|;\s*)(ehsa_admin_session|__Host-ehsa_admin_session)=[^;]+/.test(cookie)) {
        response.statusCode = 401;
        response.end(JSON.stringify({ message: "Administrator sign-in is required." }));
        return;
      }
    }
    if (request.url === "/api/admin/students/stats") {
      response.end(JSON.stringify({ total: 8, active: 6, branchCount: 2, branches: [] }));
      return;
    }
    if (request.url === "/api/admin/registrations/stats") {
      response.end(JSON.stringify({
        total: 7,
        pending: 2,
        approved: 4,
        rejected: 1,
        correctionRequired: 0
      }));
      return;
    }
    response.statusCode = 404;
    response.end(JSON.stringify({ message: "Not found." }));
  });
  await new Promise(function (resolve) { upstream.listen(0, "127.0.0.1", resolve); });
  const upstreamUrl = "http://127.0.0.1:" + upstream.address().port;

  const server = createAuthServer({ dbPath: databasePath, studentApiUrl: upstreamUrl });
  t.after(async function () {
    await new Promise(function (resolve) { server.close(resolve); });
    await new Promise(function (resolve) { upstream.close(resolve); });
    fs.rmSync(directory, { recursive: true, force: true });
  });
  await server.authReady;
  await new Promise(function (resolve) { server.listen(0, "127.0.0.1", resolve); });
  const baseUrl = "http://127.0.0.1:" + server.address().port;
  const login = await fetch(baseUrl + "/api/admin/auth/login", {
    method: "POST",
    headers: { Origin: baseUrl, "Content-Type": "application/json" },
    body: JSON.stringify({ email: "dashboard@example.test", password: password })
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie").split(";")[0];

  const dashboard = await fetch(baseUrl + "/api/admin/dashboard/stats", {
    headers: { Cookie: cookie }
  });
  assert.equal(dashboard.status, 200);
  assert.deepEqual(await dashboard.json(), {
    totalStudents: 8,
    totalBranches: 2,
    pendingRegistrations: 2,
    approvedStudents: 4,
    totalExaminations: 1,
    totalRooms: 1,
    assignedSeats: 0,
    pendingAllocations: 0,
    availableSeats: 20,
    activeInvigilators: 0,
    upcomingExaminations: 0
  });

  const reportPdf = await fetch(baseUrl + "/api/admin/reports/summary.pdf", {
    headers: { Cookie: cookie }
  });
  assert.equal(reportPdf.status, 200);
  assert.match(reportPdf.headers.get("content-type"), /application\/pdf/);
  assert.match(Buffer.from(await reportPdf.arrayBuffer()).toString("ascii", 0, 5), /^%PDF-/);
});

test("Admin examination, hall and notice operations persist in SQLite", async function (t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "ehsa-operations-"));
  const databasePath = path.join(directory, "auth.sqlite");
  const database = openDatabase(databasePath);
  const password = "operations-admin-password";
  database.prepare(`
    INSERT INTO admins (email, password_hash, created_at, role, status)
    VALUES (?, ?, ?, 'MAIN_ADMIN', 'ACTIVE')
  `).run(
    "operations@example.test",
    await hashPassword(password),
    new Date().toISOString()
  );
  database.close();

  const server = createAuthServer({ dbPath: databasePath });
  t.after(async function () {
    await new Promise(function (resolve) { server.close(resolve); });
    fs.rmSync(directory, { recursive: true, force: true });
  });
  await server.authReady;
  await new Promise(function (resolve) { server.listen(0, "127.0.0.1", resolve); });
  const baseUrl = "http://127.0.0.1:" + server.address().port;
  const originHeaders = { Origin: baseUrl, "Content-Type": "application/json" };

  const login = await fetch(baseUrl + "/api/admin/auth/login", {
    method: "POST",
    headers: originHeaders,
    body: JSON.stringify({ email: "operations@example.test", password: password })
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const authenticatedHeaders = Object.assign({}, originHeaders, { Cookie: cookie });

  const forgot = await fetch(baseUrl + "/api/admin/auth/forgot-password", {
    method: "POST",
    headers: originHeaders,
    body: JSON.stringify({ email: "operations@example.test" })
  });
  assert.equal(forgot.status, 503);
  assert.deepEqual(await forgot.json(), {
    code: "PASSWORD_RESET_NOT_CONFIGURED",
    message: "Admin email recovery is not configured. Contact the Main Admin or use the secure administrator password reset procedure."
  });

  const unauthorized = await fetch(baseUrl + "/api/admin/exams");
  assert.equal(unauthorized.status, 401);

  const exam = await fetch(baseUrl + "/api/admin/exams", {
    method: "POST",
    headers: authenticatedHeaders,
    body: JSON.stringify({
      name: "Database Systems End-Semester",
      subject: "Database Systems",
      subjectCode: "CS501",
      maximumMarks: 50,
      examDate: "2026-12-20",
      startTime: "09:00",
      endTime: "12:00",
      reportingTime: "08:30",
      branch: "CSE",
      semester: 5,
      academicYear: "2026-27",
      examType: "END_SEMESTER",
      session: "MORNING",
      status: "Published"
    })
  });
  assert.equal(exam.status, 201);
  const examList = await fetch(baseUrl + "/api/admin/exams", { headers: { Cookie: cookie } });
  assert.equal(examList.status, 200);
  const examItem = (await examList.json()).items[0];
  assert.equal(examItem.name, "Database Systems End-Semester");
  assert.equal(examItem.maximumMarks, 50);

  const editedExam = await fetch(baseUrl + "/api/admin/exams/" + encodeURIComponent(examItem.id), {
    method: "PATCH",
    headers: authenticatedHeaders,
    body: JSON.stringify({ maximumMarks: 75 })
  });
  assert.equal(editedExam.status, 200);
  const refreshedExams = await fetch(baseUrl + "/api/admin/exams", { headers: { Cookie: cookie } });
  assert.equal((await refreshedExams.json()).items[0].maximumMarks, 75);

  const room = await fetch(baseUrl + "/api/admin/rooms", {
    method: "POST",
    headers: authenticatedHeaders,
    body: JSON.stringify({
      roomCode: "A-101",
      name: "Main Examination Hall",
      building: "Main Block",
      floor: "Ground",
      rows: 5,
      benchesPerRow: 10,
      accessibleSeats: 2,
      status: "Available",
      isActive: true
    })
  });
  assert.equal(room.status, 201);
  const rooms = await fetch(baseUrl + "/api/admin/rooms", { headers: { Cookie: cookie } });
  assert.equal(rooms.status, 200);
  const roomList = await rooms.json();
  assert.equal(roomList.items[0].capacity, 100);
  const floorFilter = roomList.items[0].floorCode.toLowerCase();
  const roomOverview = await fetch(
    baseUrl + "/api/admin/rooms/overview?floor=" +
      encodeURIComponent(floorFilter) + "&session=morning",
    { headers: { Cookie: cookie } }
  );
  assert.equal(roomOverview.status, 200);
  const overview = await roomOverview.json();
  assert.equal(overview.session, "MORNING");
  assert.equal(overview.sections["GROUND FLOOR"][0].roomCode, "A-101");

  const notice = await fetch(baseUrl + "/api/admin/notices", {
    method: "POST",
    headers: authenticatedHeaders,
    body: JSON.stringify({
      title: "Carry College ID",
      body: "Students must carry the college identity card.",
      category: "NOTICE",
      isPublished: true
    })
  });
  assert.equal(notice.status, 201);
  const notices = await fetch(baseUrl + "/api/admin/notices", { headers: { Cookie: cookie } });
  assert.equal(notices.status, 200);
  assert.equal((await notices.json()).items[0].title, "Carry College ID");

  const persisted = openDatabase(databasePath);
  assert.equal(persisted.prepare("SELECT COUNT(*) AS count FROM examinations").get().count, 1);
  assert.equal(persisted.prepare("SELECT COUNT(*) AS count FROM rooms").get().count, 1);
  assert.equal(persisted.prepare("SELECT COUNT(*) AS count FROM notices").get().count, 1);
  assert.equal(persisted.prepare("SELECT COUNT(*) AS count FROM admin_password_reset_tokens").get().count, 0);
  persisted.close();
});

test("QR verification authenticates tickets, prevents duplicate check-ins, and exports safe attendance", async function (t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "ehsa-qr-"));
  const databasePath = path.join(directory, "qr.sqlite");
  const qrSecretKey = "unit-test-qr-secret";
  const database = openDatabase(databasePath, { qrSecretKey: qrSecretKey });
  const password = "test-only-password-123";
  database.prepare(`
    INSERT INTO admins (email, password_hash, created_at, role, status)
    VALUES (?, ?, ?, 'MAIN_ADMIN', 'ACTIVE')
  `).run("qr-admin@example.test", await hashPassword(password), new Date().toISOString());
  database.prepare(`
    INSERT INTO examinations (
      exam_id, name, subject, exam_date, reporting_time, start_time, end_time,
      branch, semester, status, seating_published, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `).run(
    "EX-QR-1", "QR Attendance Test", "Testing", "2099-12-20",
    "08:30", "09:00", "12:00", "CSE", "5", "Scheduled", new Date().toISOString()
  );
  database.prepare(`
    INSERT INTO rooms (
      room_id, building, floor, rows, columns, capacity, status, created_at,
      hall_code, hall_name
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run("A-101", "Main Block", "Ground", 5, 10, 50, "Available",
    new Date().toISOString(), "A-101", "Main Examination Hall");
  database.prepare(`
    INSERT INTO students (student_id, roll_number, password_hash, full_name, branch, semester, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run("S-QR-1", "R-QR-1", "not-a-login-password", "QR Test Student",
    "CSE", "5", "Inactive", new Date().toISOString());
  database.prepare(`
    INSERT INTO students (student_id, roll_number, password_hash, full_name, branch, semester, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run("S-QR-2", "R-QR-2", "not-a-login-password",
    '=HYPERLINK("https://example.test","formula")', "CSE", "5", "Inactive",
    new Date().toISOString());
  const planId = database.prepare(`
    INSERT INTO seating_plans (exam_id, version, status, created_at, published_at)
    VALUES (?, 1, 'PUBLISHED', ?, ?)
  `).run("EX-QR-1", new Date().toISOString(), new Date().toISOString()).lastInsertRowid;
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const insertAllocation = database.prepare(`
    INSERT INTO seating_allocations (
      exam_id, student_id, room_id, seat_number, row_number, column_number,
      is_published, ticket_number, qr_token, qr_token_ciphertext,
      qr_expires_at, plan_id, generated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)
  `);
  const firstToken = "A".repeat(43);
  const secondToken = "B".repeat(43);
  insertAllocation.run("EX-QR-1", "S-QR-1", "A-101", "A-101-R01-B01-LEFT",
    1, 1, "T-EX-QR-1-001", firstToken, null, null, planId, new Date().toISOString());
  insertAllocation.run("EX-QR-1", "S-QR-2", "A-101", "A-101-R01-B01-RIGHT",
    1, 1, "T-EX-QR-1-002", hashQrToken(secondToken),
    encryptQrToken(secondToken, qrSecretKey),
    new Date(Date.now() - 60 * 1000).toISOString(), planId, new Date().toISOString());
  database.close();

  const server = createAuthServer({ dbPath: databasePath, qrSecretKey: qrSecretKey });
  t.after(async function () {
    await new Promise(function (resolve) { server.close(resolve); });
    fs.rmSync(directory, { recursive: true, force: true });
  });
  await server.authReady;
  await new Promise(function (resolve) { server.listen(0, "127.0.0.1", resolve); });
  const baseUrl = "http://127.0.0.1:" + server.address().port;
  const headers = { Origin: baseUrl, "Content-Type": "application/json" };
  const unauthorized = await fetch(baseUrl + "/api/admin/qr/verify", {
    method: "POST",
    headers: headers,
    body: JSON.stringify({ examId: "EX-QR-1", token: firstToken })
  });
  assert.equal(unauthorized.status, 401);

  const login = await fetch(baseUrl + "/api/admin/auth/login", {
    method: "POST",
    headers: headers,
    body: JSON.stringify({ email: "qr-admin@example.test", password: password })
  });
  assert.equal(login.status, 200);
  headers.Cookie = login.headers.get("set-cookie").split(";")[0];

  for (const page of ["qr-verification", "attendance"]) {
    const pageResponse = await fetch(baseUrl + "/pages/" + page + ".html", {
      headers: { Cookie: headers.Cookie }
    });
    assert.equal(pageResponse.status, 200);
  }
  const protectedScanner = await fetch(baseUrl + "/pages/qr-verification.html", {
    redirect: "manual"
  });
  assert.equal(protectedScanner.status, 302);

  const publishedExams = await fetch(baseUrl + "/api/admin/qr/exams", { headers: headers });
  assert.equal(publishedExams.status, 200);
  assert.equal((await publishedExams.json()).items[0].id, "EX-QR-1");

  const wrongExam = await fetch(baseUrl + "/api/admin/qr/verify", {
    method: "POST",
    headers: headers,
    body: JSON.stringify({ examId: "EX-OTHER", token: firstToken })
  });
  assert.equal(wrongExam.status, 409);
  assert.equal((await wrongExam.json()).verificationStatus, "WRONG_EXAM");

  const verified = await fetch(baseUrl + "/api/admin/qr/verify", {
    method: "POST",
    headers: headers,
    body: JSON.stringify({ examId: "EX-QR-1", token: firstToken })
  });
  assert.equal(verified.status, 200);
  assert.equal((await verified.json()).attendanceStatus, "PRESENT");

  const duplicate = await fetch(baseUrl + "/api/admin/qr/verify", {
    method: "POST",
    headers: headers,
    body: JSON.stringify({ examId: "EX-QR-1", token: firstToken })
  });
  assert.equal((await duplicate.json()).verificationStatus, "ALREADY_CHECKED_IN");

  const expired = await fetch(baseUrl + "/api/admin/qr/verify", {
    method: "POST",
    headers: headers,
    body: JSON.stringify({ examId: "EX-QR-1", token: secondToken })
  });
  assert.equal(expired.status, 410);
  assert.equal((await expired.json()).verificationStatus, "EXPIRED");

  const manual = await fetch(baseUrl + "/api/admin/attendance", {
    method: "POST",
    headers: headers,
    body: JSON.stringify({ examId: "EX-QR-1", studentId: "S-QR-2", status: "ABSENT" })
  });
  assert.equal(manual.status, 200);
  const attendance = await fetch(baseUrl + "/api/admin/attendance?examId=EX-QR-1", {
    headers: headers
  });
  const attendancePayload = await attendance.json();
  assert.equal(attendancePayload.present, 1);
  assert.equal(attendancePayload.absent, 1);

  const csv = await fetch(baseUrl + "/api/admin/attendance/export.csv?examId=EX-QR-1", {
    headers: headers
  });
  assert.equal(csv.status, 200);
  assert.match(await csv.text(), /'=HYPERLINK/);
  const persisted = openDatabase(databasePath);
  assert.equal(persisted.prepare(
    "SELECT COUNT(*) AS count FROM attendance WHERE exam_id='EX-QR-1'"
  ).get().count, 2);
  const protectedTicket = persisted.prepare(
    "SELECT qr_token, qr_token_ciphertext FROM seating_allocations WHERE ticket_number='T-EX-QR-1-001'"
  ).get();
  assert.notEqual(protectedTicket.qr_token, firstToken);
  assert.equal(protectedTicket.qr_token.length, 64);
  assert.ok(protectedTicket.qr_token_ciphertext.startsWith("v1."));
  assert.equal(persisted.prepare(
    "SELECT COUNT(*) AS count FROM qr_scan_logs WHERE exam_id='EX-OTHER' AND scan_status='WRONG_EXAM'"
  ).get().count, 1);
  persisted.close();
});

test("student seat lookup returns only verified published allocations", async function (t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "ehsa-seat-lookup-"));
  const databasePath = path.join(directory, "auth.sqlite");
  const qrSecretKey = "unit-test-seat-lookup-secret";
  const database = openDatabase(databasePath, { qrSecretKey: qrSecretKey });
  const now = new Date().toISOString();
  database.prepare(`
    INSERT INTO examinations (
      exam_id, name, subject, exam_date, reporting_time, start_time, end_time,
      branch, semester, status, seating_published, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Scheduled', 1, ?)
  `).run("EX-LOOKUP-1", "Database Systems Examination", "Database Systems",
    "2099-12-20", "08:30", "09:00", "12:00", "CSE", "5", now);
  database.prepare(`
    INSERT INTO rooms (
      room_id, building, floor, rows, columns, capacity, created_at,
      hall_code, hall_name
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run("ROOM-LOOKUP-1", "Main Block", "Ground", 5, 10, 50, now,
    "FF 10", "First Floor Examination Hall");
  database.prepare(`
    INSERT INTO students (
      student_id, roll_number, password_hash, full_name, branch, semester, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run("STU-LOOKUP-1", "26CSE991", "not-a-login-password",
    "Lookup Test Student", "CSE", "5", "Inactive", now);
  const planId = database.prepare(`
    INSERT INTO seating_plans (exam_id, version, status, created_at, published_at)
    VALUES (?, 1, 'PUBLISHED', ?, ?)
  `).run("EX-LOOKUP-1", now, now).lastInsertRowid;
  database.prepare(`
    INSERT INTO seating_allocations (
      exam_id, student_id, room_id, seat_number, row_number, column_number,
      is_published, ticket_number, qr_token, qr_token_ciphertext,
      qr_expires_at, plan_id, generated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)
  `).run("EX-LOOKUP-1", "STU-LOOKUP-1", "ROOM-LOOKUP-1",
    "FF 10-R01-B03-LEFT", 1, 3, "T-LOOKUP-1", hashQrToken("lookup-token"),
    encryptQrToken("lookup-token", qrSecretKey),
    new Date(Date.now() + 60 * 60 * 1000).toISOString(), planId, now);
  database.close();

  const studentSessionToken = "s".repeat(43);
  let upstreamReceivedCookie = "";
  const photoDataUrl = await QRCode.toDataURL("photo fixture");
  const upstream = http.createServer(async function (request, response) {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const payload = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    upstreamReceivedCookie = request.headers.cookie || "";
    response.setHeader("Content-Type", "application/json");
    if (upstreamReceivedCookie !== "ehsa_student_session=" + studentSessionToken) {
      response.statusCode = 401;
      response.end(JSON.stringify({ message: "Sign in to your student account to continue." }));
      return;
    }
    if (request.url !== "/internal/seat-lookup/identity" ||
        payload.rollNumber.toLowerCase() !== "26cse991" ||
        payload.dateOfBirth !== "2005-04-12") {
      response.statusCode = 404;
      response.end(JSON.stringify({ message: "Roll number or date of birth was not accepted." }));
      return;
    }
    response.end(JSON.stringify({
      student: {
        studentId: "STU-LOOKUP-1",
        rollNumber: "26CSE991",
        fullName: "Lookup Test Student",
        department: "Computer Science",
        branchCode: "CSE",
        academicYear: "2026-27",
        semester: 5,
        division: "A",
        photoDataUrl: photoDataUrl
      }
    }));
  });
  await new Promise(function (resolve) { upstream.listen(0, "127.0.0.1", resolve); });
  const server = createAuthServer({
    dbPath: databasePath,
    qrSecretKey: qrSecretKey,
    studentApiUrl: "http://127.0.0.1:" + upstream.address().port
  });
  t.after(async function () {
    await new Promise(function (resolve) { server.close(resolve); });
    await new Promise(function (resolve) { upstream.close(resolve); });
    fs.rmSync(directory, { recursive: true, force: true });
  });
  await server.authReady;
  await new Promise(function (resolve) { server.listen(0, "127.0.0.1", resolve); });
  const baseUrl = "http://127.0.0.1:" + server.address().port;
  const headers = { Origin: baseUrl, "Content-Type": "application/json" };

  const homepage = await fetch(baseUrl + "/index.html");
  assert.equal(homepage.status, 200);
  const homepageHtml = await homepage.text();
  assert.ok(homepageHtml.indexOf('class="hero-section"') < homepageHtml.indexOf('id="seat-lookup"'));
  assert.ok(homepageHtml.indexOf('id="seat-lookup"') < homepageHtml.indexOf('id="features"'));
  assert.match(homepageHtml, /Find Your Exam Hall &amp; Seat/);
  assert.match(homepageHtml, /js\/seat-lookup\.js/);

  const unauthenticated = await fetch(baseUrl + "/api/student/seat-lookup", {
    method: "POST",
    headers: headers,
    body: JSON.stringify({ rollNumber: "26CSE991", dateOfBirth: "2005-04-12" })
  });
  assert.equal(unauthenticated.status, 401);
  assert.equal((await unauthenticated.json()).message,
    "Sign in to your student account to view your examination details.");
  assert.equal(upstreamReceivedCookie, "");

  const adminOnly = await fetch(baseUrl + "/api/student/seat-lookup", {
    method: "POST",
    headers: Object.assign({}, headers, { Cookie: "ehsa_admin_session=admin-only-token" }),
    body: JSON.stringify({ rollNumber: "26CSE991", dateOfBirth: "2005-04-12" })
  });
  assert.equal(adminOnly.status, 401);
  assert.equal(upstreamReceivedCookie, "");

  const authenticatedHeaders = Object.assign({}, headers, {
    Cookie: "ehsa_admin_session=admin-only-token; ehsa_student_session=" + studentSessionToken
  });
  const invalidDate = await fetch(baseUrl + "/api/student/seat-lookup", {
    method: "POST",
    headers: authenticatedHeaders,
    body: JSON.stringify({ rollNumber: "26CSE991", dateOfBirth: "2005-04-13" })
  });
  assert.equal(invalidDate.status, 404);
  assert.equal((await invalidDate.json()).message, "Roll number or date of birth was not accepted.");
  assert.equal(upstreamReceivedCookie, "ehsa_student_session=" + studentSessionToken);

  const found = await fetch(baseUrl + "/api/student/seat-lookup", {
    method: "POST",
    headers: authenticatedHeaders,
    body: JSON.stringify({ rollNumber: "26CSE991", dateOfBirth: "2005-04-12" })
  });
  assert.equal(found.status, 200);
  const result = await found.json();
  assert.equal(result.status, "published");
  assert.equal(result.student.fullName, "Lookup Test Student");
  assert.equal(result.student.studentId, "STU-LOOKUP-1");
  assert.equal(result.student.branchCode, "CSE");
  assert.equal(result.student.division, "A");
  assert.match(result.student.photoDataUrl, /^data:image\/png;base64,/);
  assert.equal(result.collegeName, "");
  assert.equal(upstreamReceivedCookie, "ehsa_student_session=" + studentSessionToken);
  assert.deepEqual(Object.assign({}, result.items[0], { qrCodeDataUrl: undefined }), {
    examId: "EX-LOOKUP-1",
    examName: "Database Systems Examination",
    subject: "Database Systems",
    subjectCode: "",
    maximumMarks: 10,
    examDate: "2099-12-20",
    reportingTime: "08:30",
    startTime: "09:00",
    endTime: "12:00",
    hallNumber: "FF 10",
    hallName: "First Floor Examination Hall",
    building: "Main Block",
    floor: "Ground",
    benchNumber: "T03",
    seatNumber: "FF 10-R01-T03-LEFT",
    ticketNumber: "T-LOOKUP-1",
    qrCodeDataUrl: undefined
  });
  assert.match(result.items[0].qrCodeDataUrl, /^data:image\/png;base64,/);
  assert.doesNotMatch(JSON.stringify(result), /2005-04-12|password|email/i);
  assert.equal(found.headers.get("cache-control"), "no-store");

  const admitCardPdf = await fetch(baseUrl + "/api/student/seat-lookup.pdf", {
    method: "POST",
    headers: authenticatedHeaders,
    body: JSON.stringify({
      rollNumber: "26CSE991",
      dateOfBirth: "2005-04-12",
      examId: "EX-LOOKUP-1"
    })
  });
  assert.equal(admitCardPdf.status, 200);
  assert.match(admitCardPdf.headers.get("content-type"), /application\/pdf/);
  assert.match(Buffer.from(await admitCardPdf.arrayBuffer()).toString("ascii", 0, 5), /^%PDF-/);
  const qrDatabase = openDatabase(databasePath, { qrSecretKey: qrSecretKey });
  assert.equal(decryptQrToken(
    qrDatabase.prepare("SELECT qr_token_ciphertext FROM seating_allocations WHERE ticket_number='T-LOOKUP-1'").get().qr_token_ciphertext,
    qrSecretKey
  ), "lookup-token");
  qrDatabase.close();

  const unpublished = openDatabase(databasePath);
  unpublished.prepare("UPDATE seating_plans SET status='DRAFT' WHERE id=?").run(planId);
  const notPublished = await fetch(baseUrl + "/api/student/seat-lookup", {
    method: "POST",
    headers: authenticatedHeaders,
    body: JSON.stringify({ rollNumber: "26CSE991", dateOfBirth: "2005-04-12" })
  });
  assert.equal(notPublished.status, 200);
  assert.deepEqual(await notPublished.json(), {
    status: "not_published",
    message: "Your seating arrangement has not been published yet.",
    student: {
      studentId: "STU-LOOKUP-1",
      fullName: "Lookup Test Student",
      rollNumber: "26CSE991",
      department: "Computer Science",
      branchCode: "CSE",
      academicYear: "2026-27",
      semester: "5",
      division: "A",
      collegeName: "",
      photoDataUrl: photoDataUrl
    }
  });
  unpublished.close();
});

test("student seat lookup rate limits attempts", async function (t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "ehsa-seat-lookup-rate-"));
  const databasePath = path.join(directory, "auth.sqlite");
  const upstream = http.createServer(function (_request, response) {
    response.writeHead(404, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ message: "Not accepted." }));
  });
  await new Promise(function (resolve) { upstream.listen(0, "127.0.0.1", resolve); });
  const server = createAuthServer({
    dbPath: databasePath,
    studentApiUrl: "http://127.0.0.1:" + upstream.address().port
  });
  t.after(async function () {
    await new Promise(function (resolve) { server.close(resolve); });
    await new Promise(function (resolve) { upstream.close(resolve); });
    fs.rmSync(directory, { recursive: true, force: true });
  });
  await server.authReady;
  await new Promise(function (resolve) { server.listen(0, "127.0.0.1", resolve); });
  const baseUrl = "http://127.0.0.1:" + server.address().port;
  const headers = { Origin: baseUrl, "Content-Type": "application/json" };
  const request = function () {
    return fetch(baseUrl + "/api/student/seat-lookup", {
      method: "POST",
      headers: headers,
      body: JSON.stringify({ rollNumber: "26CSE991", dateOfBirth: "2005-04-12" })
    });
  };
  for (let attempt = 0; attempt < 20; attempt += 1) {
    assert.equal((await request()).status, 404);
  }
  const limited = await request();
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("retry-after"), "900");
});

test("seating generation follows single and paired bench modes", async function (t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "ehsa-seating-modes-"));
  const databasePath = path.join(directory, "auth.sqlite");
  const upstream = http.createServer(function (request, response) {
    if (request.url === "/api/admin/branches") {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify([
        { code: "CSE", name: "Computer Science", groupType: "TECH" },
        { code: "ECE", name: "Electronics", groupType: "CORE" }
      ]));
      return;
    }
    if (request.url === "/api/admin/students/branch-stats") {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify([
        { code: "CSE", count: 2 },
        { code: "ECE", count: 1 }
      ]));
      return;
    }
    if (request.url.startsWith("/api/admin/students?")) {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({
        pages: 1,
        items: [
          { studentId: "STU-001", rollNumber: "CSE-001", fullName: "Student One", accountStatus: "ACTIVE", branchCode: "CSE", semester: 5 },
          { studentId: "STU-002", rollNumber: "CSE-002", fullName: "Student Two", accountStatus: "ACTIVE", branchCode: "CSE", semester: 5 },
          { studentId: "STU-003", rollNumber: "ECE-001", fullName: "Student Three", accountStatus: "ACTIVE", branchCode: "ECE", semester: 5 }
        ]
      }));
      return;
    }
    response.writeHead(404, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ message: "Not found." }));
  });
  await new Promise(function (resolve) { upstream.listen(0, "127.0.0.1", resolve); });
  const database = openDatabase(databasePath);
  const password = "seating-test-password";
  database.prepare(`
    INSERT INTO admins (email, password_hash, created_at, role, status)
    VALUES (?, ?, ?, 'MAIN_ADMIN', 'ACTIVE')
  `).run("seating-admin@example.test", await hashPassword(password), new Date().toISOString());
  database.close();

  const server = createAuthServer({
    dbPath: databasePath,
    studentApiUrl: "http://127.0.0.1:" + upstream.address().port
  });
  t.after(async function () {
    await new Promise(function (resolve) { server.close(resolve); });
    await new Promise(function (resolve) { upstream.close(resolve); });
    fs.rmSync(directory, { recursive: true, force: true });
  });
  await server.authReady;
  await new Promise(function (resolve) { server.listen(0, "127.0.0.1", resolve); });
  const baseUrl = "http://127.0.0.1:" + server.address().port;
  const headers = { Origin: baseUrl, "Content-Type": "application/json" };
  const login = await fetch(baseUrl + "/api/admin/auth/login", {
    method: "POST",
    headers: headers,
    body: JSON.stringify({ email: "seating-admin@example.test", password: password })
  });
  assert.equal(login.status, 200);
  headers.Cookie = login.headers.get("set-cookie").split(";")[0];

  const room = await fetch(baseUrl + "/api/admin/rooms", {
    method: "POST",
    headers: headers,
    body: JSON.stringify({
      roomCode: "H01",
      name: "Main Hall",
      building: "Main Building",
      floor: "Ground",
      rows: 2,
      benchesPerRow: 2,
      seatsPerBench: 2
    })
  });
  assert.equal(room.status, 201);

  for (const testCase of [
    { type: "END_SEMESTER", mode: "SINGLE", capacity: 4, positions: ["SINGLE", "SINGLE"] },
    { type: "SESSIONAL_1", mode: "PAIRED", capacity: 8, positions: ["LEFT", "RIGHT"] },
    { type: "SESSIONAL_2", mode: "SINGLE", requestedMode: "SINGLE", capacity: 4, positions: ["SINGLE", "SINGLE"] }
  ]) {
    const examResponse = await fetch(baseUrl + "/api/admin/exams", {
      method: "POST",
      headers: headers,
      body: JSON.stringify({
        name: testCase.type + " seating test",
        subject: "Engineering",
        branch: "CSE",
        semester: 5,
        examDate: "2099-12-20",
        startTime: "09:00",
        endTime: "12:00",
        examType: testCase.type,
        seatingMode: testCase.requestedMode
      })
    });
    assert.equal(examResponse.status, 201);
    const exam = await examResponse.json();
    if (testCase.mode === "PAIRED") {
      const unconfigured = await fetch(baseUrl + "/api/admin/seating/generate", {
        method: "POST",
        headers: headers,
        body: JSON.stringify({ examId: exam.id, roomIds: ["H01"], semester: "5" })
      });
      assert.equal(unconfigured.status, 409);

      const invalidPairing = await fetch(baseUrl + "/api/admin/exams/" + exam.id + "/pairings", {
        method: "PUT",
        headers: headers,
        body: JSON.stringify({ groups: [{ technicalBranch: "CSE", coreBranch: "CSE" }] })
      });
      assert.equal(invalidPairing.status, 400);
      const pairing = await fetch(baseUrl + "/api/admin/exams/" + exam.id + "/pairings", {
        method: "PUT",
        headers: headers,
        body: JSON.stringify({ groups: [{ technicalBranch: "CSE", coreBranch: "ECE" }] })
      });
      assert.equal(pairing.status, 200);
      assert.equal((await pairing.json()).total, 1);
    }
    const generated = await fetch(baseUrl + "/api/admin/seating/generate", {
      method: "POST",
      headers: headers,
      body: JSON.stringify({ examId: exam.id, roomIds: ["H01"], branch: "CSE", semester: "5" })
    });
    assert.equal(generated.status, 201);
    const generatedSummary = await generated.json();
    assert.equal(generatedSummary.capacity, testCase.capacity);
    assert.equal(generatedSummary.pendingPairing, testCase.mode === "PAIRED" ? 1 : 0);
    const plans = await fetch(baseUrl + "/api/admin/seating/plans?examId=" + encodeURIComponent(exam.id), {
      headers: { Cookie: headers.Cookie }
    });
    assert.equal(plans.status, 200);
    const plan = (await plans.json()).items[0];
    assert.equal(plan.seatingMode, testCase.mode);
    assert.deepEqual(plan.allocations.map(function (item) { return item.seatNumber.split("-").pop(); }), testCase.positions);
    assert.equal(plan.pendingPairingStudents.length, testCase.mode === "PAIRED" ? 1 : 0);
    if (testCase.mode === "PAIRED") {
      assert.deepEqual(plan.allocations.map(function (item) { return item.studentId; }), ["STU-001", "STU-003"]);
      assert.equal(plan.pendingPairingStudents[0].studentId, undefined);
      assert.equal(plan.pendingPairingStudents[0].rollNumber, "CSE-002");
      const lockedPairing = await fetch(baseUrl + "/api/admin/exams/" + exam.id + "/pairings", {
        method: "PUT",
        headers: headers,
        body: JSON.stringify({ groups: [{ technicalBranch: "CSE", coreBranch: "ECE" }] })
      });
      assert.equal(lockedPairing.status, 409);
    }
    assert.ok(plan.allocations.every(function (item) { return /-T\d{2}-(LEFT|RIGHT|SINGLE)$/.test(item.seatNumber); }));
    assert.equal(new Set(plan.allocations.map(function (item) {
      return item.rowNumber + "-" + item.columnNumber;
    })).size, testCase.mode === "SINGLE" ? 2 : 1);
  }
});
