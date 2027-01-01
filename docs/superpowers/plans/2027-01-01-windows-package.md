# Windows Server Package Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A double click on `Kur.cmd` installs or updates VaxenPing on the shared Windows Server 2022, with its own Node.js and PostgreSQL.

**Architecture:** A build script puts the Nuxt output, `node.exe`, PostgreSQL and a few Node.js tools into one folder and a zip. PowerShell scripts, adapted from VaxenDesk, install that folder to `C:\VaxenPing`, run the database as a Windows service and the app as a scheduled task, and go back to the old version if an update fails.

**Tech Stack:** Node.js, `pg`, PostgreSQL 18, Windows PowerShell 5.1, Task Scheduler, `node --test`, Windows Sandbox.

**Spec:** `docs/superpowers/specs/2027-01-01-windows-package-design.md`

**Model (read only, never change it):** `C:\Users\seyhu\OneDrive\Masaüstü\full-stack\nuxt\VaxenDesk\deploy\windows`, called MODEL below.

## Global Constraints

- No new dependencies. pnpm only. No product code outside the files listed in the tasks.
- No code comments anywhere, also not in `.ps1`, `.cmd` and `caddy.txt`. The `#` lines inside `ayarlar.env` are text for the owner.
- `.mjs`: 4 spaces, no semicolons, single quotes, like `scripts/` and `tests/`. `.ps1`: 2 spaces, like MODEL.
- `.ps1` and `Oku.txt`: UTF-8 with BOM. `.cmd`: ASCII with CRLF. `Oku.txt`: CRLF.
- PowerShell must run in Windows PowerShell 5.1. Accounts only by SID, except the service account name.
- Messages to the owner: simple Turkish like MODEL. Messages of the Node.js tools: ASCII English.
- Secrets never on a command line, in a log or on the screen. Never open, print or commit a `.env`.
- Names: `C:\VaxenPing`, service `VaxenPingDB`, tasks `VaxenPing Sunucu`, `VaxenPing Yedek`, `VaxenPing Veritabani`, mutex `Global\VaxenPingKurulum`, ports 4100 and 5440.
- Never run an install, uninstall, task or service command on the development PC. The real scripts run only in Windows Sandbox.
- Never touch the databases `api_monitor` and `api_monitor_wt` or the PostgreSQL server on port 5432. Use a throwaway server as described in `docs/superpowers/plans/2027-01-01-without-redis.md`, "A database for the tests". These tests need its superuser; the user `test` there is one.
- Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

1. **The update is cut off at any step, also during the way back:** the next `Kur.cmd` ends with a running version and matching data, and a backup is never restored twice. Simulated in Task B, real in Task C.
2. **The database process dies by itself:** Windows sees a normal stop and starts nothing, so our task has to. Task C.
3. **The server already has a variable `DATABASE_URL` or `PGHOST`:** the tools must still use our database. Task B.
4. **The owner saves `ayarlar.env` with a BOM, CRLF or an empty value:** the settings still arrive, and an empty registration value closes registration. Task A.
5. **The owner runs an older package by mistake:** it stops before anything changes, and the running server stays up. Tasks A and B, real in Task C.

## Order and ownership

Tasks A and B start from the same commit in two worktrees and run at the same time. Task C follows after both branches are merged.

| Files | Owner |
| --- | --- |
| `deploy/windows/build.mjs`, `deploy/windows/README.md`, `deploy/windows/program/*.mjs`, `deploy/windows/program/tools/` | A |
| `scripts/grant-admin.mjs`, `package.json`, `.gitignore`, `.gitattributes`, `README.md` | A |
| `tests/windowsBuild.test.mjs`, `tests/windowsSupervise.test.mjs`, `tests/windowsBackup.test.mjs`, `tests/db/windowsTools.test.mjs` | A |
| `deploy/windows/*.cmd`, `deploy/windows/Oku.txt`, `deploy/windows/caddy.txt`, `deploy/windows/program/*.ps1`, `deploy/windows/sandbox/` | B |
| `tests/windowsScripts.test.mjs` | B |

If a task needs a change in a file of the other, stop and report it. Task C may change all of them.

## Contract between A and B

Both tasks rely on exactly this.

**Package layout:** as in the spec, section "Build". In the package the tools are in `program\app\server\tools`. `settings.json`:

```json
{ "version": "2027.01.01-aabb065", "builtAt": "<ISO time>", "publicOrigin": "https://ping.vaxen.space", "port": 4100, "databasePort": 5440, "postgresVersion": "18.4" }
```

**Manifest `program\dosyalar.txt`:** one line for each file, `<size> <path relative to the package root with backslashes>\n`, without itself. Made by `packageList(folder: string): string`, exported by `build.mjs`. Importing `build.mjs` runs nothing.

**Tools:** exit 0 or 1. On 1, one line on stderr without secrets. `<u>` is `--env-file=C:\VaxenPing\veri\ayarlar.env`, `<a>` is `--env-file=C:\VaxenPing\veri\yonetici.env`. stdout is UTF-8 with `\n`.

| Call (`node.exe ...`) | stdout on success |
| --- | --- |
| `<u> <a> setup.mjs` | nothing |
| `<u> migrate.mjs <migrationsDir> --pending` | one integer |
| `<u> migrate.mjs <migrationsDir>` | one name per line, nothing if all are applied |
| `<u> backup.mjs <gece\|guncelleme> <backupDir> <pgBinDir> [logFile]` | the full path of the new file, `<kind>-YYYY-MM-DD_HH-MM-SS.dump` (UTC) |
| `<u> <a> restore.mjs <dumpFile> <pgBinDir>` | nothing |
| `<u> grant-admin.mjs <username>` | one line. An unknown user gives exit 1 and `User not found` |
| `<u> describe-settings.mjs` | `{"mail":true,"registration":false,"blocked":["203.0.113.10"]}`. Needs no database |

All tools except `describe-settings.mjs` and `grant-admin.mjs` wait up to 60 seconds for a database that is starting. The app must be stopped before `restore.mjs`. The tools do not stop services.

**Supervisor:** `node.exe program\supervise.mjs`, working directory `program`. It reads `settings.json` beside it and `..\veri\ayarlar.env`, and writes `..\log\sunucu.log`.

**`caddy.txt`:** the block of the spec with the text `PUBLIC_HOST` exactly once. The build replaces it.

**Marks, written and read only by B:** `program\saglam.txt`, `program\kayit-yedegi.txt`, `program-eski\goc-basladi.txt`. They are never in a package.

---

### Task A: Node.js side

**Files:**
- Create: `deploy/windows/build.mjs`, `deploy/windows/README.md`, `deploy/windows/program/supervise.mjs`, `deploy/windows/program/limited-log.mjs`, `deploy/windows/program/tools/{connection,setup,migrate,backup,restore,describe-settings}.mjs`, `.gitattributes`
- Modify: `scripts/grant-admin.mjs`, `package.json`, `.gitignore`, `README.md`
- Test: `tests/windowsBuild.test.mjs`, `tests/windowsSupervise.test.mjs`, `tests/windowsBackup.test.mjs`, `tests/db/windowsTools.test.mjs`

**Interfaces, produced:**

```ts
// deploy/windows/program/limited-log.mjs, unchanged from MODEL program/limited-log.mjs
createLimitedLog(file: string, maxBytes?: number): (text: string) => void

// deploy/windows/program/supervise.mjs, from MODEL program/supervise.mjs
serverEnvironment(settings, values: Record<string, string>, env = process.env): Record<string, string>
supervise(root: string, options?: { restartDelayMs?: number }): () => void

// deploy/windows/program/tools/connection.mjs
connect(url: string, options?: { database?: string, waitMs?: number }): Promise<pg.Client>
readTarget(url: string): { host: string, port: string, user: string, password: string, database: string }
postgresEnvironment(url: string, env = process.env): Record<string, string>
runPostgres(binDir: string, name: string, args: string[], url: string): Promise<void>
runTool(work: () => Promise<void>): Promise<void>

// one export each, and a main part behind import.meta.main
setUp(databaseUrl: string, adminUrl: string): Promise<void>
migrate(databaseUrl: string, dir: string, options?: { onApplied?: (name: string) => void }): Promise<string[]>
countPending(databaseUrl: string, dir: string): Promise<number>
backUp(databaseUrl: string, kind: string, folder: string, binDir: string, now?: Date): Promise<string>
outdatedBackups(names: string[], kind: string): string[]
restore(databaseUrl: string, adminUrl: string, dumpFile: string, binDir: string): Promise<void>
describeSettings(env: Record<string, string | undefined>): { mail: boolean, registration: boolean, blocked: string[] }

// deploy/windows/build.mjs, from MODEL build.mjs
isPublicOrigin(value: string): boolean
isSupportedNode(version: string): boolean
readOptions(args: string[]): { publicOrigin: string, postgres: string, vcruntime: string } | null
packageVersion(date: Date, commit: string, isDirty: boolean): string
packageList(folder: string): string
findLinks(folder: string): string[]
findLongPaths(folder: string, limit = 150): string[]
isWantedPostgresFile(path: string): boolean
copyMigrations(from: string, to: string): void
caddyBlock(template: string, publicOrigin: string): string
```

#### Supervisor and settings

- [ ] **A1: Write the failing tests** in `tests/windowsSupervise.test.mjs`

| Test | Assertions |
| --- | --- |
| The server gets only the known variables | For `env` with `SystemRoot`, `TEMP`, `TMP`, `PATH`, `DATABASE_URL=outer`, `NODE_OPTIONS` and `values` with the five keys plus `NODE_OPTIONS`, `APP_URL`, `PORT` and `MONITORING_ROLE`, the keys are exactly the 13 of the spec (3 + 5 fixed + 5). `DATABASE_URL` comes from `values`, `APP_URL` is `settings.publicOrigin`, `PORT` is `'4100'`, `HOST` and `TRUSTED_PROXY_IP` are `127.0.0.1` |
| An empty value stays, a missing one is not added | `NUXT_PUBLIC_REGISTRATION_ENABLED: ''` gives `''`; without it the key is absent |
| A file with BOM, CRLF and a quoted `#` is read | `supervise` with a fake `app/server/index.mjs` that prints its environment as JSON. The file starts with `\uFEFF# x\r\n` and has `SMTP_URL="smtp://a:b#c@d"`. The log contains the value and the empty registration value |
| It starts again after a crash and reads the file again | Fake server exits with 3, `restartDelayMs: 50`. The log has `The server ended with code 3`, and a value changed in between appears after the restart |
| A missing `ayarlar.env` is logged and tried again | No throw, then the file is written and the server starts |
| `describeSettings` | `mail` is true only if `SMTP_URL` and `MAIL_FROM` are both not empty. `registration`: missing and `' TRUE '` are true; `''`, `'1'` and `'false'` are false. `blocked` is split at commas and trimmed, empty entries left out |

Take the two log tests from MODEL `program/program.test.mjs`, `describe('the log')`, and write them for `node --test`.

- [ ] **A2: Run** `node --test tests/windowsSupervise.test.mjs`. Expected: FAIL, modules not found.
- [ ] **A3: Implement** the two program files and `describe-settings.mjs`. Read the file with `util.parseEnv` in `start()`. The registration rule follows `destr` in Nitro and `shared/utils/registration.ts`.
- [ ] **A4: Run** the same command. Expected: PASS. **Commit** `feat: supervise the server on Windows`.

#### Database tools

- [ ] **A5: Write the failing tests** in `tests/db/windowsTools.test.mjs`

Each test makes its own databases with names from `getTestUrl()` plus a suffix that still ends in `_test`, and drops them and its roles afterwards. `binDir` is `process.env.TEST_POSTGRES_BIN ?? 'C:/Program Files/PostgreSQL/18/bin'`; the backup tests are skipped with a message if `pg_dump.exe` is missing there. Use `runPrisma` and `connect` from `tests/db/helpers.mjs`. Folders with migrations for the tests are temporary copies made with `copyMigrations`.

| Test | Assertions |
| --- | --- |
| `setUp` creates role and database, and can run again | Role has `rolsuper`, `rolcreatedb`, `rolcreaterole` false and owns the database. Login with the password of `DATABASE_URL` works. After a second run with another password only the new one works, if the server uses a password method; otherwise compare `pg_authid.rolpassword` before and after |
| A fresh database gets all migrations | `migrate` returns all names in order, `countPending` is the full number before and 0 after. Checksum equals the SHA-256 of the LF file, `applied_steps_count` is 1, `finished_at` is set |
| A second run does nothing | Returns `[]`, rows unchanged |
| `countPending` changes nothing | On an empty database `_prisma_migrations` does not exist afterwards |
| A failing migration leaves no trace | An extra migration `CREATE TABLE "Trace" (); SELECT 1/0;`: rejects, no table, no row, earlier migrations stay |
| An unfinished row is refused | A row without `finished_at` and `rolled_back_at`: `migrate` and `countPending` reject. With `rolled_back_at` set, the migration counts as missing and is applied |
| A newer database is refused | A row for `29990101000000_future`: both reject, and the message names it |
| Two runs at once apply everything once | `Promise.all` of two `migrate` calls: together they return each name once |
| Prisma accepts our result | After `migrate`: `runPrisma(['migrate', 'deploy'])` and `['migrate', 'status']` succeed, and the row count is unchanged |
| We accept Prisma's result | After `runPrisma(['migrate', 'deploy'])`: `countPending` is 0, `migrate` returns `[]` |
| Backup and restore bring the data back | Add a user with a Turkish name, `backUp`, delete the user, add another, `restore`: only the first user exists. The database is owned by the app role, no `_geri` or `_eski` is left, `countPending` is 0 |
| A broken backup changes nothing | `restore` with a file cut to half rejects. The current data is unchanged, and no `_geri` is left |
| Leftovers of a cut-off restore do not block | `_geri` and `_eski` exist beforehand: `restore` succeeds |
| A failed backup leaves no file | `binDir` without `pg_restore`: rejects, no `.dump` and no partial file |
| Errors hide the password | `setup.mjs` as a child process with a wrong admin password: exit 1, stderr is one line and contains neither password nor URL |

In `tests/windowsBackup.test.mjs`, without a database: `outdatedBackups` keeps the newest 7 of its kind, returns older ones and all `<kind>-*.partial-*`, and never files of the other kind or with unknown names (from MODEL `program/program.test.mjs`).

- [ ] **A6: Run** `node --test tests/windowsBackup.test.mjs` and, with `TEST_DATABASE_URL`, `node --test tests/db/windowsTools.test.mjs`. Expected: FAIL, modules not found.
- [ ] **A7: Implement the tools.** Decisions that the signatures leave open:
  - `connect` tries again every 500 ms on `ECONNREFUSED` and `57P03` until `waitMs` (60000) is over. Any other error ends it.
  - `postgresEnvironment` is `env` without `PG*`, `DATABASE_URL` and `DATABASE_ADMIN_URL`, plus `PGPASSWORD`. Host, port, user and database go as arguments. All parts of the URL are decoded.
  - `runPostgres` starts `<name>.exe` with `windowsHide` and rejects with the program name and exit code. Output of the program is not passed on.
  - `runTool` prints `error.message` of our own errors, otherwise `The database answered with an error (<code>)`, and sets exit code 1.
  - `setUp` runs `SET log_min_error_statement = 'panic'` and `SET log_statement = 'none'` first, connects to the database of `adminUrl`, and quotes with `client.escapeIdentifier` and `client.escapeLiteral`.
  - `migrate` holds one connection with a session lock: `pg_try_advisory_lock(72707369)` every 500 ms, at most 60 s. After the lock it creates the table if it is missing:

```sql
CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
    "id" VARCHAR(36) PRIMARY KEY NOT NULL,
    "checksum" VARCHAR(64) NOT NULL,
    "finished_at" TIMESTAMPTZ,
    "migration_name" VARCHAR(255) NOT NULL,
    "logs" TEXT,
    "rolled_back_at" TIMESTAMPTZ,
    "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    "applied_steps_count" INTEGER NOT NULL DEFAULT 0
)
```

  - Checksums of applied migrations are not compared, like `prisma migrate deploy`.
  - `backUp` takes the time format and the partial name from MODEL `program/backup.mjs`. The main part appends one line with time and result to `logFile`, if given, also after a failure.
  - `restore`: drop leftovers, create `<name>_geri` from `template0` owned by the app role, `pg_restore --no-owner --exit-on-error --single-transaction` as the app role, end other connections to `<name>`, both renames in one transaction, then drop `<name>_eski`. If that last drop fails, the restore still counts as done.
- [ ] **A8:** Remove the dotenv import from `scripts/grant-admin.mjs`. In `package.json`: `"admin:grant": "node --env-file-if-exists=.env scripts/grant-admin.mjs"` and `"package:server": "node deploy/windows/build.mjs"`. `dotenv` stays, `prisma.config.ts` uses it. Add to `windowsTools.test.mjs`: as a child process with `DATABASE_URL` in the environment, the script makes an existing user an active admin, and gives exit 1 and `User not found` for an unknown one.
- [ ] **A9: Run** both files of A6 again, `pnpm test` and `pnpm test:db`. Expected: PASS. **Commit** `feat: add database tools for the Windows package`.

#### Build

- [ ] **A10: Write the failing tests** in `tests/windowsBuild.test.mjs`

| Test | Assertions |
| --- | --- |
| Origin and Node.js version | The origin cases of MODEL `program/program.test.mjs`. Supported: `22.22.3`, `24.15.0`, `26.0.0`, `26.14.0`. Not: `22.22.2`, `23.0.0`, `24.14.9`, `25.9.0` |
| `readOptions` | Takes the origin first and the two options in any order. `null` for a missing, unknown or repeated option |
| `packageVersion` | `2027.01.01-aabb065`, and with `-dirty` |
| `findLinks` | Finds a junction in a nested folder, `[]` after the copy with `cpSync(..., { recursive: true, dereference: true })` |
| `findLongPaths` | 150 characters are allowed, 151 are returned |
| `isWantedPostgresFile` | Paths relative to the archive with `/`. True: `bin/postgres.exe`, `bin/libpq.dll`, `bin/icudt77.dll`, `lib/plpgsql.dll`, `share/postgres.bki`, `share/timezone/UTC`, `share/extension/plpgsql.control`. False: `bin/pgbench.exe`, `bin/wxbase3210u_vc_x64_custom.dll`, `bin/testplug.dll`, `bin/libecpg.dll`, `lib/libpq.lib`, `lib/libpgport.a`, `lib/plperl.dll`, `lib/jsonb_plpython3.dll`, `lib/pltcl.dll`, `share/extension/plperl.control`, `share/locale/tr/x.mo`, `share/doc/x`, `share/man/x`, `include/x.h` |
| `copyMigrations` | A CRLF file arrives with LF. `migration_lock.toml` is left out. A folder without `migration.sql` throws |
| `caddyBlock` | Replaces `PUBLIC_HOST` with the host. Throws if the text is missing or there twice |
| `packageList` | Size, backslashes and line form of the contract |
| Our own files | The `.mjs` files of `deploy/windows` are ASCII and have no comment lines |

- [ ] **A11: Run** `node --test tests/windowsBuild.test.mjs`. Expected: FAIL.
- [ ] **A12: Implement `build.mjs`** from MODEL `build.mjs` (`stop`, `pnpm`, `build`, the checks at the end). Order:
  1. Check options, platform, Node.js version, the two folders, all three VC++ DLLs, and that `bin/postgres.exe --version` says 18. Nothing is deleted before.
  2. Read commit and dirty state, run `pnpm build`.
  3. Copy by name, so that `sandbox/`, `README.md` and `build.mjs` never get in: the seven files of the root, the six `.ps1`, the two `.mjs`, the tools, `scripts/grant-admin.mjs`, `node.exe`, `.output` as real folders, migrations, PostgreSQL.
  4. Licenses: files in the archive folder whose name contains `license` or `copyright`, and `doc/**/legalnotice.html`. One of them has to contain `PostgreSQL` and `Regents of the University of California`.
  5. Delete the argon2 prebuilds except `win32-x64`.
  6. Stop if there is a link, a path that is too long, or a file whose name starts with `.env`. Start the copied `postgres.exe` and `initdb.exe` with `--version`, with only `System32` in `PATH`.
  7. Write `settings.json`, then `dosyalar.txt`, then the zip with `%SystemRoot%\System32\tar.exe -a -c -f`, with the files directly in the root of the zip. Print version, both paths and the SHA-256.
- [ ] **A13:** `.gitignore`: `release`. `.gitattributes`:

```text
deploy/windows/** text=auto eol=lf
deploy/windows/*.cmd text eol=crlf
deploy/windows/Oku.txt text eol=crlf
prisma/migrations/** text eol=lf
```

- [ ] **A14: Run** the test file, then `pnpm test`, `pnpm typecheck`. Expected: PASS. The full build needs the files of Task B and is proven in Task C. Until then run steps 1 and 2 and check that it stops with the name of the first missing file. **Commit** `feat: build the Windows Server package`.

#### Documents

- [ ] **A15: Write `deploy/windows/README.md`** in the structure of MODEL `README.md`. It must contain:
  - Build: the two folders, where they come from (the EDB binaries archive of PostgreSQL 18 and the VC++ redistributable), and that security fixes of Node.js and PostgreSQL arrive only with a new package.
  - Use: a table of the five commands. What it sets up: accounts, rights, three tasks, service, ports. Update and cut-off update.
  - Settings, and the backup folder with a warning that all copies are on the same machine.
  - Restoring a backup by hand, in an administrator PowerShell: stop and disable the three tasks, run `restore.mjs`, then `migrate.mjs`, enable and start the tasks. Give the exact commands with the paths of the contract, and start with the removal of `DATABASE_URL`, `DATABASE_ADMIN_URL` and `PG*` from that window.
  - Caddy: DNS, before the change, the seven steps in MODEL's order with `caddy.txt`, the way back, and that the other apps are checked first.
  - What it does not do, and what has to be checked by hand on the real server: restart of the machine, Caddy, a check of the other apps.
- [ ] **A16:** In `README.md` add `### Windows Server` after "Build and start": what the package is, the build command, a link. Add `deploy/` to the project structure and `pnpm package:server` to the scripts.
- [ ] **A17: Run** `pnpm test`, `pnpm test:db`, `pnpm typecheck`, `pnpm build`. Expected: PASS. **Commit** `docs: describe the Windows Server package`.

---

### Task B: PowerShell side

**Files:**
- Create: `deploy/windows/{Kur,Durum,Ayarlar,Yonetici,Kaldir}.cmd`, `deploy/windows/Oku.txt`, `deploy/windows/caddy.txt`, `deploy/windows/program/{common,install,status,settings,admin,uninstall}.ps1`, `deploy/windows/sandbox/{run.mjs,scenario.ps1}`
- Test: `tests/windowsScripts.test.mjs`

**Interfaces:**
- Consumes: the contract above. Task A is not there yet, so the tests replace `Invoke-Tool`.
- Produces, in `common.ps1` unless noted:

| Function | Contract | From MODEL |
| --- | --- | --- |
| `Test-Administrator`, `Start-AsAdministrator`, `Enter-Setup`, `Write-Failure`, `Read-Settings`, `Remove-Folder`, `Get-Listener`, `Read-Url`, `Test-OnlyLocal` | Only names changed | `common.ps1` |
| `Get-OwnProcess` | `node`, `pg_dump`, `pg_restore` with a path below `$program` | `common.ps1` |
| `Get-DatabaseProcess` | Processes with a path below `$program\postgres\bin`, except `pg_dump` and `pg_restore` | new |
| `Read-LocalHealth([int]$port)` | `/api/health`, returns the answer only if `status` is `ok` | `common.ps1` |
| `Wait-Healthy($settings, [int]$seconds = 60)` | Health and `Test-OnlyLocal`. The answer has no version, so none is compared | `common.ps1` |
| `Register-Tasks([switch]$OnlyAtStartup)` | The three tasks. With the switch: no repetition for the server, and the task `VaxenPing Veritabani` is removed | `common.ps1` |
| `Stop-Tasks`, `Remove-Tasks` | All three tasks | `common.ps1` |
| `Invoke-Tool([string]$folder, [string]$name, [string[]]$arguments, [switch]$Admin)` | Runs `<folder>\node.exe <folder>\app\server\tools\<name>`, returns stdout lines, throws with the stderr line on exit 1 | new |
| `Test-DatabaseService` | `$true` if the service exists and its path points into `$program\postgres` and `$data\postgres` | new |
| `Start-Database`, `Stop-Database`, `Remove-Database` | `Stop-Database` waits for `Get-DatabaseProcess` to be empty, ends the rest after 60 s. `Remove-Database` stops, runs `sc.exe delete`, waits until the service is gone | new |
| `Test-Package`, `Test-TrustedOwner`, `Invoke-Icacls`, `New-RealFolder`, `Move-Folder`, `Save-HealthyMark`, `Test-Unfinished`, `Start-Server`, `Suspend-Server` (`install.ps1`) | Only names changed | `install.ps1` |
| `Initialize-Folders`, `Protect-Program([string]$folder)`, `Set-SettingsAccess` | The table "Rights" of the spec. Nothing recursive through `veri`. Links are refused as in `Reset-Access` | `install.ps1`, `Initialize-Folders`, `Reset-Access` |
| `New-Secret` | 32 random bytes in hex | new |
| `Initialize-Settings($settings)` | Writes `ayarlar.env` only if it is missing | new |
| `Initialize-Database($settings)` | `yonetici.env`, `initdb`, rename. Does nothing if `veri\postgres` exists | new |
| `Write-DatabaseConfig($settings)` | `vaxenping.conf` and exactly one `include` line | new |
| `Register-Database` | `pg_ctl register` if the service is missing, `sc.exe failure`, `sc.exe failureflag` | new |
| `Update-Database` | setup, `--pending`, mark `goc-basladi.txt` if it is an update and the number is not 0, migrate | new |
| `Backup-Database`, `Restore-Database` | `Backup-Database` returns the path. `Restore-Database` runs only if `program-eski\goc-basladi.txt` exists and deletes it after success | `install.ps1`, `Backup-Registry`, `Restore-Registry` |
| `Restore-OldVersion`, `Complete-LastUpdate`, `Install-Program($settings)` | The order of the spec, sections "Update", "Way back", "A cut-off update" | `install.ps1`, same names |
| `Test-AddressInList([string]$address, [string[]]$list)` (`status.ps1`) | Compares bytes, IPv4 and IPv6, single addresses and CIDR | new |

- [ ] **B1: Write the failing tests** in `tests/windowsScripts.test.mjs`. Take the harness of MODEL `program/scripts.test.mjs` (`LOAD`, `SIMULATE`, `powershell`, `encode`, `installed`) and change it to `node --test`. Keep its safety: the functions are read from the files, `C:\VaxenPing` is replaced by a temporary folder with `ığş` in its name, and every function that reaches tasks, services or `icacls` is a stub that throws unless a test replaces it. Skip on other systems.

| Test | Assertions |
| --- | --- |
| Text rules | `.ps1` and `Oku.txt` start with a BOM. `.cmd` is ASCII, every line ends with CRLF. No line of `.ps1`, `.cmd` or `caddy.txt` is a comment, checked for `.ps1` with the PowerShell tokenizer. `caddy.txt` contains `PUBLIC_HOST` once. No file contains 64 hex digits in a row |
| All scripts parse | No parse error in any `.ps1` |
| `Test-Package` | Complete is true; missing file, other size and missing list are false |
| `Invoke-Tool` ignores the variables of the machine | With `DATABASE_URL=outer`, `PGHOST=outer` and `NODE_OPTIONS` set, a small tool that prints its environment shows the values of the file and no `PGHOST` or `NODE_OPTIONS`. Arguments with spaces and Turkish letters arrive unchanged. 200 KB on stdout and stderr do not block. Exit 1 throws the stderr line |
| `Initialize-Settings` | An existing file stays byte for byte. A new one has no BOM, starts with a comment, and has the five keys |
| `Write-DatabaseConfig` twice | One `include` line, the lines of the spec |
| A healthy update | Order of steps: pending, stop app, backup, stop database, moves, start database, setup, migrate, start app. Mark is there, `program-eski` has the old version |
| An update without a migration that fails | The old version runs, `Restore-Database` did not restore |
| An update with a migration that fails | The old version runs on the data of the backup |
| An older package | `--pending` throws: nothing was stopped, moved or backed up |
| Cut off at every step, then run again | For a good and a bad new version, with and without a migration, cut at step 1 to the last, then once more during the repair. Finally the new version runs with migrated data, or after a bad one the old version with its data. Each backup is restored at most once |
| A new program without its migration is not healthy | Cut before migrate: `Complete-LastUpdate` goes back, even though the health stub says ok |
| A failed first install | Tasks, service and program are gone, `veri` stays. A second run succeeds and uses the same `ayarlar.env`. A leftover `postgres-yeni` is replaced |
| `Test-AddressInList` | `203.0.113.10` in itself and in `203.0.113.0/24`, not in `203.0.114.0/24`. `2001:db8::1` in `2001:db8:0::/64`. IPv4 never in an IPv6 range |

- [ ] **B2: Run** `node --test tests/windowsScripts.test.mjs`. Expected: FAIL, files missing.
- [ ] **B3: Implement `common.ps1` and `install.ps1`.** Decisions that the table leaves open:
  - `Invoke-Tool` uses `System.Diagnostics.Process` with both outputs redirected, read at the same time, and decoded as UTF-8. It removes the variables named in the spec, "Settings and secrets". With `2>&1`, PowerShell 5.1 would turn stderr into an exception.
  - The service SID comes from `sc.exe showsid VaxenPingDB`, which also works before the service exists. Find the SID by pattern `S-1-5-80-[\d-]+`, because the text is translated.
  - The password file is created with its rights before the password is written, and deleted in `finally`. The installing user gets his rights by SID.
  - The path of the service is read from `Win32_Service.PathName` and compared with `/` turned into `\`, without regard to case.
  - Port 5440 is ours only if all its listeners are in `Get-DatabaseProcess`.
  - Settings and triggers of the server task are those of MODEL. `VaxenPing Yedek`: 04:15, limit 30 minutes. `VaxenPing Veritabani`: as S-1-5-18, every 5 minutes, limit 1 minute.
  - All refusals of the spec come before the first change. Each has its own Turkish sentence that ends with what the owner can do.
  - `install.ps1` copies the four other `.cmd` files to `C:\VaxenPing`.
- [ ] **B4: Run** the tests. Expected: PASS. **Commit** `feat: install and update VaxenPing on Windows Server`.
- [ ] **B5: Implement `status.ps1`, `settings.ps1`, `admin.ps1`, `uninstall.ps1`, the `.cmd` files, `Oku.txt`, `caddy.txt`.** From MODEL: `status.ps1`, `uninstall.ps1`, `Kur.cmd`, and `Durum.cmd` for the other four.
  - `status.ps1` reads mail, registration and blocked addresses from `describe-settings.mjs`. The warning about the public name is shown only if it resolves. Exit 0 only if the app and the database service run.
  - `settings.ps1 -Quiet` opens no Notepad and restarts at once. On failure it shows the last 15 lines of `sunucu.log` and exits with 1.
  - `admin.ps1` takes the name from `-Username` or asks. An unknown user gets his own Turkish sentence that says to register first.
  - `Oku.txt` has the sections of MODEL without the promotion page, plus first steps after the installation: give `caddy.txt` to the person who runs Caddy, register, `Yonetici.cmd`, then set registration to `false` with `Ayarlar.cmd`.
- [ ] **B6: Run** the tests. Expected: PASS. **Commit** `feat: add status, settings and removal for Windows`.
- [ ] **B7: Write the Sandbox run.**
  - `node deploy/windows/sandbox/run.mjs [packageFolder]`, default `release/windows-server`. It makes in `release/sandbox/`: `paket1` (a copy), `paket2` (another version and an extra migration that adds the table `"SandboxProbe"`), `paket3` (an extra migration on top that runs `DELETE FROM "User"`, and an `app/server/index.mjs` that exits with 1). Each gets its own `settings.json` and a new `dosyalar.txt` from `packageList`. It writes `vaxenping.wsb` with network off, `release/sandbox` read-only, `release/sandbox-sonuc` writable and a `LogonCommand` for `scenario.ps1`, starts it, waits at most 45 minutes for `sonuc.json`, prints the result and exits 0 only if all steps passed.
  - `scenario.ps1` copies the packages to the desktop, runs the steps in order with `-Quiet`, writes `sonuc.json` after each step (`{ finished, ok, steps: [{ name, ok, seconds, detail }] }`) plus `kurulum-<n>.txt` with the output of each script, copies the logs to the result folder and shuts Sandbox down. It makes the needed user directly in the database with `psql.exe`, because the login needs https. The passwords exist only in Sandbox and are not written to the results.

| Step | Proof |
| --- | --- |
| 1 First install of `paket1` | Exit 0. Health ok. Listeners of 4100 and 5440 only on 127.0.0.1. No VC++ runtime in `System32` |
| 2 Accounts and rights | `node.exe` runs as S-1-5-20, `postgres.exe` as the service SID. `icacls` of each path of the spec has exactly the expected SIDs, the SID of the installing user nowhere. Task as `LOCAL SERVICE` and as `NETWORK SERVICE` tries to read `yonetici.env` and `veri\postgres\PG_VERSION`: refused |
| 3 No secrets | The passwords of both files are in no log, no task and no service definition |
| 4 `status.ps1` | Exit 0, shows the version, registration open, mail not set up |
| 5 `admin.ps1` | The user is `ADMIN`. An unknown name gives exit 1 |
| 6 End the `node.exe` of the app, then the supervisor | Healthy again within 30 seconds, and within 6 minutes |
| 7 End the main `postgres.exe` | The service runs again within 6 minutes, and the app is healthy without a restart |
| 8 Start `VaxenPing Yedek` | A new `gece-*.dump`, and a line in `yedek.log` |
| 9 Update to `paket2` | Exit 0, new version, `"SandboxProbe"` exists, the user is there, `guncelleme-*.dump` exists |
| 10 `paket1` over it | Exit 1, `paket2` runs on without a stop: same process ID of the app |
| 11 Update to `paket3` | Exit 1, `paket2` is healthy, the user is there |
| 12 `paket3`, `install.ps1` killed as soon as `program-eski\goc-basladi.txt` exists, then `paket2` again | Exit 0, healthy, the user is there |
| 13 Settings | Registration empty: `settings.ps1 -Quiet` exit 0, `status.ps1` shows closed. `BLOCKED_TARGET_IPS=x`: exit 1. Corrected: exit 0 |
| 14 `uninstall.ps1 -Quiet`, then `paket2` | Service, tasks and program gone, `veri` there. After the install the user and the changed settings are there |
| 15 `uninstall.ps1 -Quiet -DeleteData` | `C:\VaxenPing`, service and tasks are gone |
| 16 Nothing else changed | Firewall rules and the PATH of the machine are equal before step 1 and after step 15 |

- [ ] **B8: Add to `tests/windowsScripts.test.mjs`:** `scenario.ps1` parses and follows the text rules. **Run** `pnpm test`. Expected: PASS. **Commit** `test: prove the Windows package in Windows Sandbox`.

---

### Task C: Integration

**Files:** all of Tasks A and B, only to fix what the run finds.

**Interfaces:** consumes `pnpm package:server` from A and `sandbox/run.mjs` from B.

- [ ] **C1:** Merge both branches. Run `pnpm test`, `pnpm test:db`, `pnpm typecheck`. Expected: PASS.
- [ ] **C2:** Get the extracted EDB archive of PostgreSQL 18 and the three VC++ DLLs from the coordinator. Do not download anything yourself. Run `pnpm package:server https://ping.vaxen.space --postgres <folder> --vcruntime <folder>`. Expected: exit 0, one zip, one SHA-256. Check: seven files and `program` in the root, no link, no `.env`, `postgres/licenses` is not empty, `caddy.txt` contains `ping.vaxen.space`.
- [ ] **C3:** Extract the zip with `Expand-Archive` in PowerShell 5.1 into a new folder and compare it with `dosyalar.txt`. Expected: every file with its size.
- [ ] **C4:** Run `node deploy/windows/sandbox/run.mjs`. Expected: exit 0 and 16 steps with `ok`. If a step fails, find the cause in `release/sandbox-sonuc`, fix it with a test in the task's own test file where one can show it, build again and run the whole scenario again.
- [ ] **C5:** If step 1 or 2 shows that the virtual account cannot work, and the cause is not a missing right, use `NETWORK SERVICE` for the service. Change spec, README and step 2 with it, and report it.
- [ ] **C6:** Compare the texts with the run: README, `Oku.txt` and the spec describe what happened. In `deploy/windows/README.md` note the date of the Sandbox run and what is still unproven.
- [ ] **C7:** Run `pnpm test`, `pnpm test:db`, `pnpm typecheck`, `pnpm build` again. Expected: PASS. **Commit** `feat: prove the Windows Server package`.
