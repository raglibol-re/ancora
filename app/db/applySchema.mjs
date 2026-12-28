#!/usr/bin/env node
// Applies db/schema.sql to the database in DATABASE_URL, one statement at a time (the HTTP
// driver takes one per request). Every statement in the file can run again.
//
//   pnpm db:schema        reads DATABASE_URL from .env.local

import { readFile } from "node:fs/promises";
import { neon } from "@neondatabase/serverless";

const url = process.env.DATABASE_URL;
if (!url) {
	process.stderr.write("DATABASE_URL is not set: put the Neon connection string in .env.local.\n");
	process.exit(1);
}

const schema = await readFile(new URL("./schema.sql", import.meta.url), "utf8");
const statements = schema
	.replace(/^\s*--.*$/gm, "")
	.split(";")
	.map((statement) => statement.trim())
	.filter(Boolean);

// The original on `main` keeps its own database (docs/STARTUP_BRANCH.md). A connection to it, or to
// a copy branched from it, is refused before anything is written.
const ORIGINAL_NEON_PROJECT = "twilight-breeze-67785613";

const sql = neon(url);
const [database] = await sql.query("select current_setting('neon.project_id', true) as project");
const seen = await sql.query(
	"select current_setting('neon.branch_id', true) as branch, (select string_agg(tablename, ',' order by tablename) from pg_tables where schemaname = 'public') as tables",
);
process.stdout.write(`${JSON.stringify(seen)}\n`);
if (!database?.project) {
	process.stderr.write("The database doesn't name its Neon project, so it can't be told apart.\n");
	process.exit(1);
}
if (database.project === ORIGINAL_NEON_PROJECT) {
	process.stderr.write(
		"DATABASE_URL points at the original's Neon project. Connect the startup database instead.\n",
	);
	process.exit(1);
}
process.stdout.write(`Neon project ${database.project}\n`);
for (const statement of statements) {
	await sql.query(statement);
}
process.stdout.write(`Applied ${statements.length} statements from db/schema.sql.\n`);
