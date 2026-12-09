"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const studentScript = fs.readFileSync(
  path.join(__dirname, "..", "..", "frontend", "js", "student.js"),
  "utf8"
);

function runStudentLoginAt(url) {
  const parsedUrl = new URL(url);
  const redirects = [];
  const element = { addEventListener: function () {} };
  const context = {
    document: {
      body: { dataset: { studentPage: "login" } },
      getElementById: function () { return element; },
      querySelector: function () { return element; }
    },
    window: {
      location: {
        protocol: parsedUrl.protocol,
        hostname: parsedUrl.hostname,
        port: parsedUrl.port,
        pathname: parsedUrl.pathname,
        search: parsedUrl.search,
        hash: parsedUrl.hash,
        origin: parsedUrl.origin,
        replace: function (destination) { redirects.push(destination); }
      }
    },
    URL: URL,
    URLSearchParams: URLSearchParams,
    Intl: Intl
  };

  vm.runInNewContext(studentScript, context);
  return redirects;
}

test("student login from Live Server redirects to the app server and keeps its return path", function () {
  const redirects = runStudentLoginAt(
    "http://127.0.0.1:5500/pages/student-login.html?returnTo=%2Fpages%2Fstudent-dashboard.html#schedule"
  );

  assert.deepEqual(redirects, [
    "http://127.0.0.1:3000/pages/student-login.html?returnTo=%2Fpages%2Fstudent-dashboard.html#schedule"
  ]);
});

test("student login stays on the canonical local app origin", function () {
  assert.deepEqual(
    runStudentLoginAt("http://127.0.0.1:3000/pages/student-login.html"),
    []
  );
});
