import * as Schema from "effect/Schema";
import { describe, expect, test } from "vitest";
import { decodeInput, decodeOrNull, JsonObject, tolerant } from "../../src/core/decode.ts";
import { InvalidInput } from "../../src/core/errors.ts";
import { SetDesignSchema } from "../../src/core/studio-inputs.ts";

describe("decodeInput", () => {
  test("returns the decoded value and drops unknown keys", () => {
    const input = { mode: "avatar", params: { cells: 9999, typo: 1 }, extra: true };
    expect(decodeInput(SetDesignSchema, input)).toEqual({
      mode: "avatar",
      params: { cells: 9999 },
    });
  });

  test("throws one InvalidInput that names every wrong path", () => {
    const read = (): unknown =>
      decodeInput(SetDesignSchema, { params: { cells: "x" }, format: { id: "og", width: 1 } });

    expect(read).toThrow(InvalidInput);
    expect(read).toThrow(
      "params.cells: Expected number; format.width: Expected a value between 16 and 4096",
    );
  });

  test("reads JSON text and refuses malformed text", () => {
    const text = Schema.fromJsonString(SetDesignSchema);
    expect(decodeInput(text, '{"reset":true}')).toEqual({ reset: true });
    expect(() => decodeInput(text, '{"reset":')).toThrow(InvalidInput);
    expect(() => decodeInput(text, '{"reset":1}')).toThrow("reset: Expected boolean");
  });
});

describe("decodeOrNull", () => {
  test("accepts only plain objects as a JSON object", () => {
    expect(decodeOrNull(JsonObject, { a: 1 })).toEqual({ a: 1 });
    for (const value of [null, undefined, 1, "a", [], [1]]) {
      expect(decodeOrNull(JsonObject, value), JSON.stringify(value)).toBeNull();
    }
  });

  test("drops tolerant fields of the wrong type and keeps the rest", () => {
    const schema = Schema.Struct({
      name: tolerant(Schema.String),
      size: tolerant(Schema.Struct({ width: tolerant(Schema.Finite), height: Schema.Finite })),
    });

    expect(decodeOrNull(schema, { name: 1, size: { width: "a", height: 2 } })).toEqual({
      size: { height: 2 },
    });
    expect(decodeOrNull(schema, { name: "a", size: { width: 1 } })).toEqual({ name: "a" });
    expect(decodeOrNull(schema, [])).toBeNull();
  });
});
