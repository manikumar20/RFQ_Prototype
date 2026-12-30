import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

// Tests answer requests themselves; anything else must fail.
beforeEach(() => {
  vi.stubGlobal("fetch", (input: unknown) => {
    throw new Error(`Network is blocked in tests: ${String(input)}`);
  });
});
afterEach(cleanup);
