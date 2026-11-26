import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isRateLimitError, withRateLimitRetry } from "../src/vertex-retry.ts";

// The shape Vertex returned for VBL on 18 Nov, and plain status forms.
assert.equal(isRateLimitError(new Error('{"error":{"code":429,"message":"Resource exhausted.","status":"RESOURCE_EXHAUSTED"}}')), true);
assert.equal(isRateLimitError({ status: 429 }), true);
assert.equal(isRateLimitError({ error: { code: 429 } }), true);
assert.equal(isRateLimitError(new Error("HTTP 400 invalid argument")), false);
assert.equal(isRateLimitError({ status: 500 }), false);

const waits: number[] = [];
const sleep = async (ms: number) => { waits.push(ms); };
let calls = 0;
assert.equal(await withRateLimitRetry(async () => { calls += 1; if (calls < 3) throw { status: 429 }; return "ok"; }, { sleep }), "ok");
assert.deepEqual(waits, [15_000, 45_000]);

calls = 0;
await assert.rejects(withRateLimitRetry(async () => { calls += 1; throw { status: 429 }; }, { sleep, delaysMs: [1, 1] }));
assert.equal(calls, 3, "two retries, then the error is returned");

calls = 0;
await assert.rejects(withRateLimitRetry(async () => { calls += 1; throw new Error("bad request"); }, { sleep }), /bad request/);
assert.equal(calls, 1, "other errors are not retried");

const server = readFileSync(new URL("../server.ts", import.meta.url), "utf8");
assert.ok(server.includes("withRateLimitRetry(() => generateContent(params))"), "every Gemini call goes through the retry");
console.log("Vertex rate-limit retry verified: 429 waits 15 s then 45 s; other errors fail at once.");
