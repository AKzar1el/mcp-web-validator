// Copyright (c) 2026 AKzar1el and Web Validator contributors
// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import test from "node:test";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readBoundedRegularFile } from "../dist/bounded-file.js";

const options = { maxBytes: 32, minBytes: 1, singleLink: true, invalidMessage: "Invalid fixture file" };

async function scratch(t) {
  const dir = await fs.mkdtemp(join(tmpdir(), "wv-bounded-file-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

test("bounded reads preserve bytes and reject missing, empty, oversized and directory inputs", async (t) => {
  const dir = await scratch(t);
  const file = join(dir, "fixture");
  await assert.rejects(readBoundedRegularFile(file, options), { code: "ENOENT" });
  const bytes = Buffer.from([0, 1, 127, 128, 255]);
  await fs.writeFile(file, bytes);
  assert.deepEqual(await readBoundedRegularFile(file, options), bytes);
  await fs.writeFile(file, Buffer.alloc(32));
  assert.equal((await readBoundedRegularFile(file, options)).length, 32);
  await fs.writeFile(file, Buffer.alloc(33));
  await assert.rejects(readBoundedRegularFile(file, options), /Invalid fixture file/);
  await fs.writeFile(file, "");
  await assert.rejects(readBoundedRegularFile(file, options), /Invalid fixture file/);
  await assert.rejects(readBoundedRegularFile(dir, options));
});

test("bounded history reads reject hard-linked files without altering their contents", async (t) => {
  const dir = await scratch(t);
  const original = join(dir, "original"), link = join(dir, "link");
  await fs.writeFile(original, "sentinel");
  await fs.link(original, link);
  await assert.rejects(readBoundedRegularFile(link, options), /Invalid fixture file/);
  assert.equal(await fs.readFile(original, "utf8"), "sentinel");
  assert.equal((await readBoundedRegularFile(link, { ...options, singleLink: false })).toString(), "sentinel");
});

test("bounded reads reject both live and dangling symbolic links where supported", async (t) => {
  const dir = await scratch(t);
  const original = join(dir, "original"), link = join(dir, "link");
  await fs.writeFile(original, "sentinel");
  try { await fs.symlink(original, link, "file"); }
  catch (error) {
    if (!["EPERM", "EACCES", "ENOSYS"].includes(error?.code)) throw error;
    t.skip("File symlink creation unavailable on this system");
    return;
  }
  await assert.rejects(readBoundedRegularFile(link, options));
  await fs.unlink(original);
  await assert.rejects(readBoundedRegularFile(link, options), (error) => error.code !== "ENOENT");
});
