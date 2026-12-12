import { Attribution } from "ox/erc8021";

// Public code assigned to Ticker Tribes in Base Dashboard.
const BUILDER_CODE = "bc_n8hyrqx0";

export function getBuilderCodeSuffix(): `0x${string}` {
  return Attribution.toDataSuffix({ codes: [BUILDER_CODE] });
}

export const BUILDER_CODE_SUFFIX = getBuilderCodeSuffix();
