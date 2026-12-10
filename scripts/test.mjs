#!/usr/bin/env node
/**
 * Test runner that works in restricted environments.
 *
 * `node --test` spawns a child process per file, which some sandboxes forbid
 * (EPERM on the stdio pipe). Importing the files into one process gives the
 * same assertions and the same exit code without spawning anything.
 */
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const testsDir = path.join(root, "tests");

const files = readdirSync(testsDir)
  .filter((name) => name.endsWith(".test.ts"))
  .sort();

if (files.length === 0) {
  console.error("没有找到测试文件（tests/*.test.ts）");
  process.exit(1);
}

for (const file of files) {
  await import(pathToFileURL(path.join(testsDir, file)).href);
}
