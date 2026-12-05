import { describe, expect, it } from "vitest";
import { goldenIds, goldenSpecs } from "../../golden";
import { canvasHeights } from "../../motion";
import { parseSpec } from "../../spec";
import { contentHeight } from "./ToolCanvas";

describe("layout reservation", () => {
  it.each(goldenIds)(
    "%s fits the height its header reserves, so streaming never resizes it",
    (id) => {
      const spec = parseSpec(goldenSpecs[id] ?? "");
      const size = spec.header?.size ?? "m";
      expect(contentHeight(spec)).toBeLessThanOrEqual(canvasHeights[size]);
    },
  );
});
