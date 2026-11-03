import { test, expect } from "bun:test";
import { slugify, endpointId, sniHost } from "../src/slug";
test("slugify", () => {
  expect(slugify("Feat OAuth!")).toBe("feat-oauth");
  expect(slugify("--A__b--")).toBe("a-b");
});
test("endpoint + sni", () => {
  expect(endpointId("clipperia", "feat-oauth", "8741")).toBe("ep-clipperia-feat-oauth-8741");
  expect(sniHost("ep-clipperia-main", "jmfenix.localhost")).toBe("ep-clipperia-main.jmfenix.localhost");
});
