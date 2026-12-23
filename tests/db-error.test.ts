import assert from "node:assert/strict";
import { test } from "node:test";
import { isRejected } from "../src/lib/db-error.ts";

test("データベースが拒んだ書き込みだけを, 拒まれたとみなす", () => {
  for (const code of ["23505", "40001", "42501", "P0001", "PGRST116"]) assert.equal(isRejected({ code }), true, code);
  for (const code of ["", undefined, null, "ECONNRESET", "EPIPE", "08006", "57P01", "502"]) assert.equal(isRejected({ code }), false, String(code));
});
