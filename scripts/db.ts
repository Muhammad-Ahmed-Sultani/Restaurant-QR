// Database tooling over the Supabase Management API (HTTPS + SUPABASE_ACCESS_TOKEN).
//
//   npm run db:push   apply new files in supabase/migrations to the hosted project
//   npm run db:types  write src/lib/database.types.ts
//
// Why not the Supabase CLI binary: on the dev machine Windows Application
// Control blocks supabase.exe. Applied migrations are recorded in
// supabase_migrations.schema_migrations, the same table the CLI uses, so
// `supabase db push` stays compatible wherever the binary can run.
import { randomBytes } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { requireEnv } from "./lib/env";

const API = "https://api.supabase.com/v1";
const MIGRATIONS_DIR = path.join("supabase", "migrations");
const TYPES_FILE = path.join("src", "lib", "database.types.ts");

const projectRef = new URL(requireEnv("NEXT_PUBLIC_SUPABASE_URL")).hostname.split(".")[0];
const accessToken = requireEnv("SUPABASE_ACCESS_TOKEN");

async function api(pathname: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(`${API}/projects/${projectRef}${pathname}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Management API ${res.status}: ${text}`);
  return text ? JSON.parse(text) : null;
}

function runSql(query: string) {
  return api("/database/query", { method: "POST", body: JSON.stringify({ query }) }) as Promise<
    Record<string, unknown>[]
  >;
}

async function push() {
  await runSql(`
    create schema if not exists supabase_migrations;
    create table if not exists supabase_migrations.schema_migrations (
      version text not null primary key,
      statements text[],
      name text
    );`);

  const appliedRows = await runSql("select version from supabase_migrations.schema_migrations");
  const applied = new Set(appliedRows.map((r) => String(r.version)));

  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();
  const pending = files.filter((f) => !applied.has(f.split("_")[0]));

  if (pending.length === 0) {
    console.log("Database is up to date. Nothing to apply.");
    return;
  }

  for (const file of pending) {
    const version = file.split("_")[0];
    const name = file.slice(version.length + 1, -".sql".length);
    const sql = await readFile(path.join(MIGRATIONS_DIR, file), "utf8");
    const tag = `$m${randomBytes(6).toString("hex")}$`;
    // One transaction per file: the migration and its history row land together.
    await runSql(`begin;
${sql}
;
insert into supabase_migrations.schema_migrations (version, statements, name)
values ('${version}', array[${tag}${sql}${tag}], '${name.replace(/'/g, "''")}');
commit;`);
    console.log(`Applied ${file}`);
  }
}

async function types() {
  const body = (await api("/types/typescript?included_schemas=public")) as { types: string };
  await writeFile(TYPES_FILE, body.types);
  console.log(`Wrote ${TYPES_FILE}`);
}

const command = process.argv[2];
const commands: Record<string, () => Promise<void>> = { push, types };

if (!commands[command]) {
  console.error("Usage: tsx scripts/db.ts <push|types>");
  process.exit(1);
}

commands[command]().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
