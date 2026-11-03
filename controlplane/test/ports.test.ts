import { test, expect } from "bun:test";
import { allocatePort } from "../src/ports";
test("lowest free port", () => {
  expect(allocatePort([54320, 54321], 54320, 54999)).toBe(54322);
  expect(allocatePort([], 54320, 54999)).toBe(54320);
});
test("exhaustion throws", () => {
  expect(() => allocatePort([54320, 54321], 54320, 54321)).toThrow(/no free port/);
});
