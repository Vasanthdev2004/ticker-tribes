import { Attribution } from "ox/erc8021";

const BUILDER_CODE = "tickertribes";

export function getBuilderCodeSuffix(): `0x${string}` {
  return Attribution.toDataSuffix({ codes: [BUILDER_CODE] });
}

export const BUILDER_CODE_SUFFIX = getBuilderCodeSuffix();
