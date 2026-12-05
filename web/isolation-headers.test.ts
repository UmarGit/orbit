import { expect, it } from "vitest";
import { isolationHeaders } from "./isolation-headers";

it("declares the headers that enable crossOriginIsolated", () => {
  expect(isolationHeaders["Cross-Origin-Opener-Policy"]).toBe("same-origin");
  expect(isolationHeaders["Cross-Origin-Embedder-Policy"]).toBe("require-corp");
});
