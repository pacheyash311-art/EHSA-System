"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { validateProvisioningPassword } = require("../create-admin");

test("CLI provisioning requires at least eight characters and preserves the maximum", function () {
  assert.throws(function () {
    validateProvisioningPassword("short7");
  }, /8 to 1024/);
  assert.doesNotThrow(function () {
    validateProvisioningPassword("pass1234");
  });
  assert.throws(function () {
    validateProvisioningPassword("x".repeat(1025));
  }, /8 to 1024/);
});
