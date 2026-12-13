import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getSecret } from "./secrets.ts";

test("getSecret reads the file named by DIGEST_SECRETS_FILE, and a missing file or key gives undefined", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "digest-secrets-"));
  const file = path.join(dir, "secrets.env");
  const before = process.env.DIGEST_SECRETS_FILE;
  try {
    process.env.DIGEST_SECRETS_FILE = file;
    assert.equal(getSecret("GITHUB_TOKEN"), undefined);
    fs.writeFileSync(file, "# invented\nGITHUB_TOKEN=invented-value\nEMPTY=\n");
    assert.equal(getSecret("GITHUB_TOKEN"), "invented-value");
    assert.equal(getSecret("EMPTY"), undefined);
    assert.equal(getSecret("NOTION_TOKEN"), undefined);
  } finally {
    if (before === undefined) delete process.env.DIGEST_SECRETS_FILE;
    else process.env.DIGEST_SECRETS_FILE = before;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
