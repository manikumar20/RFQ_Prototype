# Migrations

**Only release files.** Every schema change for a release goes in one file under
`releases/`. There are no numbered `001_`… migration files.

```
config/migrations/
  releases/
    v1.0.sql    # current release — append here until it ships
    v1.1.sql    # next release, when you start it
  README.md
```

Tracked name = path relative to this folder, e.g. `releases/v1.0.sql`.

## How you work

1. **During `v1.0`** — append every `ALTER` / index / backfill to
   `releases/v1.0.sql`. Keep `config/schema/` at the same end-state.
2. **Apply** — `npm run db:migrate`.
3. **More changes in the same release** — append to the same file and run
   `npm run db:migrate` again. The runner stores a **checksum** of the file; if
   the content changed, it re-applies automatically (no manual DELETE).
4. **Next release** — create `releases/v1.1.sql` and only edit that until it
   ships. Prefer not to rewrite an already-shipped release on shared/prod DBs.

Rules of thumb:

- Mid-release column changes → same `releases/vX.Y.sql`, not a new file.
- New release version → new file (`v1.1`, `v2.0`, …).
- Prefer `IF NOT EXISTS` / `IF EXISTS` so re-runs stay safe.

## Commands

```bash
npm run db:migrate
npm run db:init
```

| Console | Meaning |
| --- | --- |
| `→ applying releases/v1.0.sql` | First time for that file |
| `→ re-applying releases/v1.0.sql (file changed)` | Same release file was edited |
| `• no migrations to apply` | Checksum already matches |

## Fresh installs

`db:init` applies `config/schema/`, then marks every release file known via
`markAllApplied()` (with checksums), so new DBs don’t replay history they
already have.

`db:reset` only runs against databases whose name ends in `_test`.

## Example

```sql
-- config/migrations/releases/v1.0.sql
ALTER TABLE auth_users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;
-- …everything else for this release…
```
