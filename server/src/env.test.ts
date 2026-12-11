import { describe, expect, test } from "bun:test";
import { parseEnvValue } from "./env.ts";

describe("parseEnvValue", () => {
  test("drops an inline comment after an unquoted value", () => {
    expect(parseEnvValue("RGAPI-0000 # DEV")).toBe("RGAPI-0000");
    expect(parseEnvValue("120   # seconds")).toBe("120");
  });

  test("keeps a # that is part of the value", () => {
    expect(parseEnvValue("pa#ss")).toBe("pa#ss");
    expect(parseEnvValue('"secret # not a comment" # comment')).toBe("secret # not a comment");
  });

  test("reads quoted, empty and comment-only values", () => {
    expect(parseEnvValue("'value'")).toBe("value");
    expect(parseEnvValue("")).toBe("");
    expect(parseEnvValue("# nothing")).toBe("");
  });
});
