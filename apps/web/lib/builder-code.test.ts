import { expect, it } from "vitest";
import { BUILDER_CODE_SUFFIX } from "./builder-code";

it("matches the ERC-8021 suffix issued to Ticker Tribes by Base Dashboard", () => {
  // Independent reference from the project's Builder Code page.
  expect(BUILDER_CODE_SUFFIX).toBe("0x62635f6e386879727178300b0080218021802180218021802180218021");
});
