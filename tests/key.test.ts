import assert from "node:assert/strict";
import { test } from "node:test";
import { keyLooksWellFormed, modelConfig, sanitizeKey } from "../api/_lib/model.ts";

test("a key pasted with trailing newline or quotes is cleaned up", () => {
  assert.equal(sanitizeKey("sk-abcdefghijklmnopqrstuvwx\n"), "sk-abcdefghijklmnopqrstuvwx");
  assert.equal(sanitizeKey('  "sk-abcdefghijklmnopqrstuvwx"  '), "sk-abcdefghijklmnopqrstuvwx");
  assert.equal(sanitizeKey("'sk-abcdefghijklmnopqrstuvwx'"), "sk-abcdefghijklmnopqrstuvwx");
  assert.equal(sanitizeKey(undefined), "");
});

test("modelConfig uses the cleaned key and the documented defaults", () => {
  const config = modelConfig({ DEEPSEEK_API_KEY: " sk-abcdefghijklmnopqrstuvwx\n" });
  assert.equal(config.apiKey, "sk-abcdefghijklmnopqrstuvwx");
  assert.equal(config.baseUrl, "https://api.deepseek.com");
  assert.equal(config.model, "deepseek-flash");
});

test("a trailing slash on a custom base URL does not produce a double slash", () => {
  const config = modelConfig({ DEEPSEEK_API_KEY: "sk-x", DEEPSEEK_BASE_URL: "https://example.com/v1/" });
  assert.equal(config.baseUrl, "https://example.com/v1");
});

test("key shape check separates a paste problem from a wrong key", () => {
  assert.equal(keyLooksWellFormed("sk-abcdefghijklmnopqrstuvwx"), true);
  assert.equal(keyLooksWellFormed(""), false);
  assert.equal(keyLooksWellFormed("not-a-deepseek-key-000000000000"), false);
  assert.equal(keyLooksWellFormed("sk-short"), false);
});
