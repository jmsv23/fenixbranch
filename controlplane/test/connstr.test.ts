import { test, expect } from "bun:test";
import { primaryUrl, directUrl } from "../src/connstr";
test("urls", () => {
  expect(primaryUrl("ep-clipperia-main.jmfenix.localhost", 5432))
    .toBe("postgres://postgres:postgres@ep-clipperia-main.jmfenix.localhost:5432/postgres?sslmode=require");
  expect(directUrl(54312)).toBe("postgres://postgres:postgres@localhost:54312/postgres");
});
