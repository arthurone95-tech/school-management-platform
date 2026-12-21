import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

import { PGlite } from "@electric-sql/pglite";

/**
 * Local test harness for database migrations.
 *
 * PGlite is a WASM build of PostgreSQL. It lets the migration and its Row Level
 * Security policies be exercised without a Supabase project, which is a
 * hardening requirement, not a substitute for it: PGlite is not Supabase, so
 * Auth Hook behaviour, the GoTrue schema and plan-specific settings still have
 * to be verified against a real non-production project.
 *
 * The stub below recreates the small part of the Supabase environment that the
 * migration depends on: the `anon`, `authenticated` and `service_role` roles,
 * the `auth.users` table, and `auth.uid()` reading the request JWT subject.
 */

const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  -- Supabase's GoTrue runs the Auth Hook as this role (migration 0002 grants
  -- execution to it).
  create role supabase_auth_admin nologin;

  create schema auth;
  create table auth.users (id uuid primary key);

  create or replace function auth.uid() returns uuid
    language sql stable
    as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;

  -- Minimal Supabase Storage shape, enough for the migrations that create
  -- bucket/object policies to apply locally.
  create schema storage;
  create table storage.buckets (
    id text primary key,
    name text not null,
    public boolean not null default false,
    file_size_limit bigint,
    allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text not null,
    owner uuid,
    created_at timestamptz not null default now()
  );
  alter table storage.objects enable row level security;
  -- Supabase grants these to client roles; RLS is the boundary, not the grant.
  grant usage on schema storage to anon, authenticated;
  grant select on storage.objects to anon, authenticated;
  grant all on storage.objects to service_role;

  create or replace function storage.foldername(name text) returns text[]
    language sql immutable
    as $$
      select string_to_array(name, '/');
    $$;
`;

const MIGRATIONS_DIR = fileURLToPath(
  new URL("../../supabase/migrations/", import.meta.url),
);

/**
 * Creates a fresh in-memory database with the Supabase stub and approved
 * migrations applied in filename order (the same order Supabase applies them).
 * Pass `before` to stop at a migration so its own normalizing work can be
 * tested against seeded pre-migration rows.
 * Runs as the superuser; use {@link actAs} to switch to a client role before
 * asserting policy behaviour.
 */
export async function createTestDatabase(
  options: {
    /** Apply only migrations whose filename sorts before this one. */
    readonly before?: string;
    /** Migration filenames to leave out (for migrations unrelated to a test). */
    readonly skip?: readonly string[];
  } = {},
): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(SUPABASE_STUB);
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith(".sql"))
    .filter((name) => options.before === undefined || name < options.before)
    .filter((name) => !options.skip?.includes(name))
    .sort();
  for (const name of files) {
    // Strip a UTF-8 BOM if an editor saved one: PostgreSQL rejects it as a
    // stray token at the start of a statement.
    await db.exec(
      readFileSync(join(MIGRATIONS_DIR, name), "utf8").replace(/^\uFEFF/, ""),
    );
  }
  return db;
}

/** Returns to the superuser session, which bypasses RLS (used for fixtures). */
export async function actAsSystem(db: PGlite): Promise<void> {
  await db.exec(
    `reset role;
     select set_config('request.jwt.claim.sub', '', false);
     select set_config('request.jwt.claim.role', '', false);`,
  );
}

/** Acts as an authenticated user with the given internal `auth.users` id. */
export async function actAsUser(db: PGlite, userId: string): Promise<void> {
  await db.exec(`set role authenticated;`);
  await db.exec(
    `select set_config('request.jwt.claim.sub', '${userId}', false);
     select set_config('request.jwt.claim.role', 'authenticated', false);`,
  );
}

/** Acts as an unauthenticated request (role `anon`). */
export async function actAsAnonymous(db: PGlite): Promise<void> {
  await db.exec(`set role anon;`);
  await db.exec(
    `select set_config('request.jwt.claim.sub', '', false);
     select set_config('request.jwt.claim.role', 'anon', false);`,
  );
}

/** Acts as the server-only secret key (`service_role`, bypasses RLS). */
export async function actAsServiceRole(db: PGlite): Promise<void> {
  await db.exec(`set role service_role;`);
  await db.exec(
    `select set_config('request.jwt.claim.sub', '', false);
     select set_config('request.jwt.claim.role', 'service_role', false);`,
  );
}
