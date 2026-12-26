import * as Effect from "effect/Effect";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as SchemaIssue from "effect/SchemaIssue";
import * as Struct from "effect/Struct";
import { InvalidInput } from "./errors.ts";

type Decodable = Schema.ConstraintDecoder<unknown>;

export const JsonObject = Schema.Record(Schema.String, Schema.Unknown);

const formatIssues = SchemaIssue.makeFormatterStandardSchemaV1();

export function decodeInput<S extends Decodable>(schema: S, input: unknown): S["Type"] {
  const decoded = Schema.decodeUnknownResult(schema, { errors: "all" })(input);
  if (Result.isSuccess(decoded)) {
    return decoded.success;
  }

  const { issues } = formatIssues(decoded.failure.issue);
  const message = issues
    .map(({ path = [], message }) =>
      path.length > 0 ? `${path.map(String).join(".")}: ${message}` : message,
    )
    .join("; ");
  throw new InvalidInput({ message, cause: decoded.failure });
}

export function decodeOrNull<S extends Decodable>(schema: S, input: unknown): S["Type"] | null {
  const decoded = Schema.decodeUnknownResult(schema)(input);
  return Result.isSuccess(decoded) ? decoded.success : null;
}

type Tolerant<S extends Schema.Constraint> = Schema.middlewareDecoding<
  Schema.optionalKey<S>,
  S["DecodingServices"]
>;

interface TolerantLambda extends Struct.Lambda {
  <S extends Schema.Constraint>(schema: S): Tolerant<S>;
  readonly "~lambda.out": this["~lambda.in"] extends Schema.Constraint
    ? Tolerant<this["~lambda.in"]>
    : never;
}

export const tolerant = Struct.lambda<TolerantLambda>((schema) =>
  Schema.optionalKey(schema).pipe(Schema.catchDecoding(() => Effect.succeedNone)),
);
