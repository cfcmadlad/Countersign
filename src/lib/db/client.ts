import postgres from "postgres";

/** Opens the database. Only server code and scripts may use this. */
export function connect(url: string, max = 5) {
  return postgres(url, {
    max,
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
export type Transaction = Parameters<Extract<Parameters<Db["begin"]>[1], (...args: never[]) => unknown>>[0];
