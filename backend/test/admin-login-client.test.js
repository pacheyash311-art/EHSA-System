"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const loginScript = fs.readFileSync(
  path.join(__dirname, "..", "..", "frontend", "js", "admin-login.js"),
  "utf8"
);

function createElement(initialClasses) {
  const classes = new Set(initialClasses || []);
  const listeners = {};
  return {
    classList: {
      add: function (name) { classes.add(name); },
      remove: function (name) { classes.delete(name); },
      toggle: function (name, force) {
        if (force === undefined) force = !classes.has(name);
        if (force) classes.add(name);
        else classes.delete(name);
        return force;
      },
      contains: function (name) { return classes.has(name); }
    },
    dataset: {},
    listeners: listeners,
    addEventListener: function (event, listener) { listeners[event] = listener; },
    querySelector: function () { return this.submitButton; },
    reportValidity: function () { return true; },
    innerHTML: "<span>Sign in securely</span>",
    disabled: false
  };
}

function createHarness(overrides) {
  const options = overrides || {};
  const message = createElement(["student-hidden"]);
  const email = { value: "admin@example.test" };
  const password = { value: "test-password" };
  const remember = { checked: false };
  const forgotEmail = { value: "admin@example.test", focus: function () {} };
  const login = createElement();
  const forgot = createElement(["student-hidden"]);
  const loginButton = createElement();
  const forgotButton = createElement();
  login.submitButton = loginButton;
  forgot.submitButton = forgotButton;
  login.elements = { email: email, password: password, remember: remember };
  forgot.elements = { email: forgotEmail };

  const controls = {
    "[data-admin-forgot-open]": createElement(),
    "[data-admin-forgot-cancel]": createElement(),
    "[data-admin-password-toggle]": createElement()
  };
  const calls = [];
  const locationChanges = [];
  const context = {
    AbortSignal: AbortSignal,
    URL: URL,
    URLSearchParams: URLSearchParams,
    document: {
      getElementById: function (id) {
        return {
          "admin-login-message": message,
          "admin-login-form": login,
          "admin-forgot-form": forgot,
          "admin-email": email,
          "admin-password": password,
          "admin-forgot-email": forgotEmail
        }[id] || null;
      },
      querySelector: function (selector) { return controls[selector]; }
    },
    window: {
      location: {
        protocol: "http:",
        hostname: "127.0.0.1",
        port: "3000",
        pathname: "/pages/admin-login.html",
        search: "",
        hash: "",
        origin: "http://127.0.0.1:3000",
        replace: function (value) { locationChanges.push(value); },
        assign: function (value) { locationChanges.push(value); }
      }
    },
    fetch: async function (url) {
      const pathName = new URL(url, "http://127.0.0.1:3000").pathname;
      calls.push(pathName);
      if (pathName === "/api/health") {
        if (options.healthError) throw options.healthError;
        return new Response(JSON.stringify(options.healthBody || {
          status: options.healthStatus === 503 ? "unavailable" : "ok",
          checks: { database: options.databaseStatus || "ok" }
        }), {
          status: options.healthStatus || 200,
          headers: { "Content-Type": "application/json" }
        });
      }
      const configured = pathName === "/api/admin/auth/forgot-password"
        ? options.forgotResponse
        : options.loginResponse;
      const result = configured || {
        status: 401,
        body: { message: "Invalid email or password.", code: "INVALID_CREDENTIALS" }
      };
      return new Response(JSON.stringify(result.body), {
        status: result.status,
        headers: { "Content-Type": "application/json" }
      });
    }
  };

  vm.runInNewContext(loginScript, context);
  return {
    calls: calls,
    message: message,
    login: login,
    forgot: forgot,
    locationChanges: locationChanges
  };
}

async function submit(form) {
  await form.listeners.submit({
    currentTarget: form,
    preventDefault: function () {}
  });
}

test("Admin login reports server errors instead of claiming the backend is unreachable", async function () {
  const harness = createHarness({
    loginResponse: {
      status: 500,
      body: { message: "EHSA could not complete sign-in. Please try again later." }
    }
  });

  await submit(harness.login);

  assert.equal(
    harness.message.textContent,
    "EHSA could not complete sign-in. Please try again later."
  );
  assert.equal(harness.calls.filter(function (path) {
    return path === "/api/health";
  }).length, 2);
});

test("Admin login stops before submitting when its database health check fails", async function () {
  const harness = createHarness({
    healthStatus: 503,
    healthBody: {
      status: "unavailable",
      checks: { database: "unavailable" }
    }
  });

  await submit(harness.login);

  assert.match(harness.message.textContent, /database is unavailable/i);
  assert.equal(harness.calls.includes("/api/admin/auth/login"), false);
});

test("Forgot Password reports that email recovery is not configured", async function () {
  const harness = createHarness({
    forgotResponse: {
      status: 503,
      body: {
        code: "PASSWORD_RESET_NOT_CONFIGURED",
        message: "Admin email recovery is not configured."
      }
    }
  });

  await submit(harness.forgot);

  assert.equal(harness.message.textContent, "Admin email recovery is not configured.");
});
