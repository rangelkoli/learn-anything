import assert from "node:assert/strict"
import test from "node:test"
import { isAllowedApiRequest } from "./request-guard.js"

test("allows the dev proxy host and matching origin", () => {
  assert.equal(isAllowedApiRequest({ host: "localhost:5173", origin: "http://localhost:5173" }), true)
})
test("allows loopback hosts without an Origin", () => {
  for (const host of ["localhost:8000", "127.0.0.1:8000", "[::1]:8000", "localhost"]) {
    assert.equal(isAllowedApiRequest({ host }), true, host)
  }
})
test("rejects foreign or missing hosts", () => {
  assert.equal(isAllowedApiRequest({ host: "evil.com" }), false)
  assert.equal(isAllowedApiRequest({ host: "evil.com:8000" }), false)
  assert.equal(isAllowedApiRequest({ host: "localhost.evil.com" }), false)
  assert.equal(isAllowedApiRequest({}), false)
})
test("rejects a mismatched Origin", () => {
  assert.equal(isAllowedApiRequest({ host: "127.0.0.1:8000", origin: "https://evil.example" }), false)
})
test("rejects the null Origin", () => {
  assert.equal(isAllowedApiRequest({ host: "127.0.0.1:8000", origin: "null" }), false)
})
