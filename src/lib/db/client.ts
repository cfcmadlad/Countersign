import postgres from "postgres";

/** Opens the database. Only server code and scripts may use this. "onStatement" sees every statement, for counting. */
export function connect(url: string, max = 5, onStatement?: (text: string) => void) {
  return postgres(url, {
    ...(onStatement && { debug: (_connection: number, text: string) => onStatement(text) }),
    max,
    ssl: new URL(url).hostname === "localhost" ? false : "require",
    idle_timeout: 20,
    max_pipeline: 1, // the pooler can lose replies when one connection sends several queries at once, and then hangs
    prepare: false, // Supabase's transaction pooler does not support prepared statements
    transform: postgres.camel,
    types: {
      // Amounts are bigint in the database and stay far below the largest safe number.
      bigint: { to: 20, from: [20], serialize: String, parse: Number },
      // Keep dates as YYYY-MM-DD text, so time zones cannot shift them.
      date: { to: 1082, from: [1082], serialize: String, parse: String },
    },
  });
}

export type Db = ReturnType<typeof connect>;
/** A connection or a transaction: anything that can run a query. */
export type Queries = Db extends postgres.Sql<infer Types> ? postgres.ISql<Types> : never;
export type Transaction = Parameters<Extract<Parameters<Db["begin"]>[1], (...args: never[]) => unknown>>[0];
