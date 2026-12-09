"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { DatabaseSync } = require("node:sqlite");
const { hashPassword, verifyPassword } = require("../auth-crypto");
const { resetAdminPassword } = require("../reset-admin-password");

async function createDatabase(t, duplicateEmails) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "ehsa-admin-reset-"));
  const databasePath = path.join(directory, "ehsa.sqlite");
  const oldPasswordHash = await hashPassword("old-admin-password");
  const otherPasswordHash = await hashPassword("other-admin-password");
  const database = new DatabaseSync(databasePath);
  database.exec(`
    CREATE TABLE admins (
      id INTEGER PRIMARY KEY,
      email TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      status TEXT NOT NULL,
      permissions TEXT NOT NULL
    );
    CREATE TABLE examinations (exam_id TEXT PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE rooms (room_id TEXT PRIMARY KEY, name TEXT NOT NULL);
    INSERT INTO admins (id, email, password_hash, role, status, permissions)
    VALUES (1, 'main@example.test', '${oldPasswordHash}', 'MAIN_ADMIN', 'ACTIVE', '[]');
    INSERT INTO admins (id, email, password_hash, role, status, permissions)
    VALUES (2, 'co@example.test', '${otherPasswordHash}', 'CO_ADMIN', 'ACTIVE', '["rooms"]');
    INSERT INTO examinations (exam_id, name) VALUES ('exam-1', 'Existing exam');
    INSERT INTO rooms (room_id, name) VALUES ('room-1', 'Existing hall');
  `);
  if (duplicateEmails) {
    database.exec(`
      INSERT INTO admins (id, email, password_hash, role, status, permissions)
      VALUES (3, 'MAIN@example.test', '${oldPasswordHash}', 'CO_ADMIN', 'ACTIVE', '[]');
    `);
  }
  database.close();
  t.after(function () {
    fs.rmSync(directory, { recursive: true, force: true });
  });
  return { databasePath, oldPasswordHash, otherPasswordHash };
}

test("Admin reset backs up the database and changes only the selected password hash", async function (t) {
  const fixture = await createDatabase(t, false);
  const reset = await resetAdminPassword(
    fixture.databasePath,
    "MAIN@example.test",
    "pass1234"
  );

  assert.equal(reset.email, "main@example.test");
  assert.equal(fs.existsSync(reset.backupPath), true);

  const database = new DatabaseSync(fixture.databasePath);
  try {
    const admins = database.prepare(`
      SELECT id, email, password_hash, role, status, permissions
      FROM admins ORDER BY id
    `).all();
    assert.equal(admins.length, 2);
    assert.equal(admins[0].role, "MAIN_ADMIN");
    assert.equal(admins[0].status, "ACTIVE");
    assert.equal(admins[0].permissions, "[]");
    assert.notEqual(admins[0].password_hash, fixture.oldPasswordHash);
    assert.equal(await verifyPassword("pass1234", admins[0].password_hash), true);
    assert.equal(admins[1].password_hash, fixture.otherPasswordHash);
    assert.equal(admins[1].permissions, '["rooms"]');
    const exam = database.prepare("SELECT exam_id, name FROM examinations").get();
    assert.equal(exam.exam_id, "exam-1");
    assert.equal(exam.name, "Existing exam");
    const room = database.prepare("SELECT room_id, name FROM rooms").get();
    assert.equal(room.room_id, "room-1");
    assert.equal(room.name, "Existing hall");
  } finally {
    database.close();
  }

  const backup = new DatabaseSync(reset.backupPath);
  try {
    const priorAdmin = backup.prepare(
      "SELECT password_hash FROM admins WHERE id = 1"
    ).get();
    assert.equal(priorAdmin.password_hash, fixture.oldPasswordHash);
  } finally {
    backup.close();
  }
});

test("Admin reset refuses unknown or ambiguous emails without changing accounts", async function (t) {
  const unknownFixture = await createDatabase(t, false);
  await assert.rejects(
    resetAdminPassword(unknownFixture.databasePath, "missing@example.test", "a-new-admin-password"),
    /No Admin account was found/
  );

  const duplicateFixture = await createDatabase(t, true);
  await assert.rejects(
    resetAdminPassword(duplicateFixture.databasePath, "main@example.test", "a-new-admin-password"),
    /More than one Admin account matches/
  );
  const database = new DatabaseSync(duplicateFixture.databasePath);
  try {
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM admins").get().count, 3);
  } finally {
    database.close();
  }
});

test("Admin reset rejects short passwords before creating a backup", async function (t) {
  const fixture = await createDatabase(t, false);
  await assert.rejects(
    resetAdminPassword(fixture.databasePath, "main@example.test", "short"),
    /between 8 and 1024/
  );
  assert.equal(fs.readdirSync(path.dirname(fixture.databasePath)).some(function (name) {
    return name.includes(".password-reset-");
  }), false);
});
