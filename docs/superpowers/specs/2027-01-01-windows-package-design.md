# Windows Server package: design

## Problem

VaxenPing has to run on a Windows Server 2022 machine that already runs VaxenDesk and another app behind one Caddy. Today that would mean installing Node.js, PostgreSQL and the Prisma tools by hand, and writing a service and backups. The owner is not a developer.

## Goal

A double click on `Kur.cmd` installs or updates VaxenPing. The package brings `node.exe`, PostgreSQL 18 and the VC++ runtime DLLs. Nothing else on the machine changes: no firewall rule, no PATH, no Caddy change, no machine-wide runtime. It feels the same as the VaxenDesk package, which is the model (`VaxenDesk/deploy/windows`, read only).

## Not included

Touching Caddy or DNS, several machines, PostgreSQL major upgrades, a general installer framework, backups on another machine.

## Approaches

| Approach | Decision | Reason |
| --- | --- | --- |
| Adapt the VaxenDesk scripts | **Chosen** | Proven on the same server, and the owner knows them |
| Installer program (Inno Setup, MSI) | Rejected | A new tool, and the repair of a cut-off update would still be our own script |
| Docker or WSL | Rejected | Changes the machine for all programs on it |
| Prisma CLI in the package | Rejected | 219 MB to apply nine SQL files. A small runner writes the same table |

## Build

`pnpm package:server https://ping.vaxen.space --postgres <folder> --vcruntime <folder>` on the development PC (Windows x64, Node.js `^24.15.0` or `>=26.0.0`, because the tools need `import.meta.main`). The first folder is the extracted EDB archive, the one with `bin`, `lib` and `share`. The second holds `vcruntime140.dll`, `vcruntime140_1.dll` and `msvcp140.dll`.

It runs `pnpm build`, writes `release/windows-server/`, then `release/VaxenPing-<version>.zip`, and prints the SHA-256 of the zip. The version is the build date and the short commit, for example `2027.01.01-aabb065`, with `-dirty` if the tree is not clean.

```text
Kur.cmd Durum.cmd Ayarlar.cmd Yonetici.cmd Kaldir.cmd Oku.txt caddy.txt
program/
  install.ps1 status.ps1 settings.ps1 admin.ps1 uninstall.ps1 common.ps1
  supervise.mjs limited-log.mjs node.exe settings.json dosyalar.txt
  app/                copy of .output
  app/server/tools/   connection.mjs setup.mjs migrate.mjs backup.mjs restore.mjs
                      grant-admin.mjs describe-settings.mjs
  migrations/         <name>/migration.sql
  postgres/           bin lib share licenses
```

- **App.** `.output/server/node_modules` holds three junctions with absolute paths of this PC. They are copied as real folders, and the build fails if any link is left. Of the argon2 prebuilds only `win32-x64` stays, and the source maps of the server are left out. The license of Node.js goes to `program\node-LICENSE.txt` if it lies next to the `node.exe` of the build; otherwise the build says that it is missing. Neither argon2 nor `node.exe` needs the VC++ runtime.
- **Tools** sit under `app/server`, so that `import 'pg'` finds `app/server/node_modules`. In the repository they are in `deploy/windows/program/tools/` and use the root `node_modules`.
- **PostgreSQL.** From `bin`: `postgres`, `initdb`, `pg_ctl`, `pg_dump`, `pg_restore`, `psql` and the DLLs, without those of Stack Builder (`wx*`), ECPG and `testplug`. `lib` without `.lib`, `.a` and the Perl, Python and Tcl modules. `share` without `locale`, `doc`, `man`. Without `locale` all messages are English, whatever the language of Windows is. The license files go to `licenses`; the build fails without the PostgreSQL license.
- **VC++ runtime.** The three DLLs lie next to the programs in `postgres/bin`.
- **Migrations** are written with LF line endings, because the checksum is taken from the bytes. The build refuses a migration with its own transaction statement or `CONCURRENTLY`, because each one runs inside a transaction.
- **`settings.json`:** `version`, `builtAt`, `publicOrigin`, `port` 4100, `databasePort` 5440, `postgresVersion`. The database port must never change in a later version, because `ayarlar.env` of an installed server contains it.
- **`dosyalar.txt`** lists size and path of each file, like the model. No path in the package is longer than 150 characters, because Windows Explorer and PowerShell 5.1 stop at 260 including the folder of the owner.

## On the server

```text
C:\VaxenPing
  Durum.cmd Ayarlar.cmd Yonetici.cmd Kaldir.cmd
  program  program-eski  program-yeni
  veri\postgres  veri\yedek  veri\ayarlar.env  veri\yonetici.env
  log
```

### Accounts

| What | Account | Reason |
| --- | --- | --- |
| Tasks `VaxenPing Sunucu`, `VaxenPing Yedek` | `NETWORK SERVICE` (S-1-5-20) | VaxenDesk's data is writable by `LOCAL SERVICE`, and VaxenPing fetches addresses typed by strangers. Neither app may read the files of the other |
| Service `VaxenPingDB` | `NT SERVICE\VaxenPingDB` | Only the database can read the data folder |
| Task `VaxenPing Veritabani` | `SYSTEM` | Runs only `System32\sc.exe start VaxenPingDB`, see below |

If the virtual account proves impossible, the service runs as `NETWORK SERVICE`. Nothing else changes then.

### Rights

All by SID, set by `icacls`. The rights of `VaxenPingDB` are set through .NET, because `icacls` refuses the SID of a service that does not exist yet. All five scripts first check that `C:\VaxenPing` and its program folders are no links and belong to Administrators or SYSTEM. "Protected" means that the folder inherits nothing.

| Path | Access besides SYSTEM and Administrators (Full) |
| --- | --- |
| `C:\VaxenPing` (protected) | S-1-5-20 RX, Users RX on this folder and its files only |
| `program*\postgres` | the service SID RX, in addition to what it inherits |
| `veri` (protected) | none |
| `veri\postgres` (protected) | the service SID Modify |
| `veri\yedek`, `log` | S-1-5-20 Modify |
| `veri\ayarlar.env` | S-1-5-20 Read |
| `veri\yonetici.env` | none |

- The model resets rights with `icacls /reset /T` on the whole data folder. Here that would take the data folder away from a running database. So no recursive change ever goes through `veri`, and rights of `program-yeni` are set before it becomes `program`.
- `initdb` gives up the Administrators group. While it runs, the SID of the installing user has Full on the new data folder, Read on the password file and RX on `program\postgres`. These entries are removed afterwards, also after a failure, and the files get Administrators as owner.

### PostgreSQL

`initdb` runs with `-U postgres --pwfile --auth-local=scram-sha-256 --auth-host=scram-sha-256 --encoding=UTF8 --locale=C --locale-provider=builtin --builtin-locale=C.UTF-8`. This was tried with PostgreSQL 18 on a Turkish Windows. It works in `veri\postgres-yeni`, which is renamed to `veri\postgres` at the end. So a folder named `postgres` is always complete, and a leftover `postgres-yeni` can be deleted.

Our settings are in `vaxenping.conf` in the data folder, included at the end of `postgresql.conf` and written again by every install:

```text
listen_addresses = '127.0.0.1'
port = 5440
password_encryption = 'scram-sha-256'
shared_buffers = '128MB'
max_connections = 40
logging_collector = on
log_directory = 'log'
log_filename = 'postgresql-%a.log'
log_rotation_age = '1d'
log_rotation_size = 0
log_truncate_on_rotation = on
```

The logs are inside the data folder, because the service account can write nowhere else. The app uses up to 20 connections.

**Service.** `pg_ctl register -N VaxenPingDB -U "NT SERVICE\VaxenPingDB" -D <data> -S auto -W`. With `-W` the service counts as started at once. The tools wait for accepted connections, so a long crash recovery does not look like a failed start.

**Recovery.** `sc.exe failure` with `failureflag 1` is set, but it helps only if `pg_ctl.exe` itself dies. If the database process ends, `pg_ctl` reports a normal stop with code 0, and Windows then starts nothing (`pgwin32_ServiceMain` in `pg_ctl.c`, PostgreSQL 18). So the task `VaxenPing Veritabani` starts the service every 5 minutes. If it already runs, that does nothing.

**Database.** The role `vaxenping`, without superuser rights, owns the database `vaxenping`, made from `template0`. Both passwords are 32 random bytes in hex.

### Settings and secrets

`ayarlar.env` is written on the first install and never overwritten, UTF-8 without BOM:

```text
# VaxenPing ayarlari. Degistirmek icin Ayarlar.cmd dosyasini kullan.
# Veritabani adresi. Bunu degistirme.
DATABASE_URL=postgresql://vaxenping:<parola>@127.0.0.1:5440/vaxenping
# Posta sunucusu, ornek smtp://KULLANICI:PAROLA@mail.example.com:587
SMTP_URL=
# Gonderen, ornek VaxenPing <bildirim@example.com>
MAIL_FROM=
# Sunucunun dis IP adresi, ornek 203.0.113.10
BLOCKED_TARGET_IPS=
# Herkes kayit olabilsin mi: true veya false
NUXT_PUBLIC_REGISTRATION_ENABLED=true
# Degerin icinde diyez isareti varsa degeri cift tirnak icine al.
```

`yonetici.env` holds `DATABASE_ADMIN_URL=postgresql://postgres:<parola>@127.0.0.1:5440/postgres`. It is written before `initdb` starts. The first line of both files is a comment, because Node.js loses the first variable if an editor adds a BOM.

Secrets never appear on a command line, in a log or on the screen. A failed statement is written to the PostgreSQL log, so `setup.mjs` turns that off for its session before it sets a password. Node.js prefers a variable that already exists over `--env-file`, and on a shared server a machine-wide `DATABASE_URL` can belong to another app. So each tool finds the paths of its `--env-file` options in `process.execArgv`, reads the files itself and uses only their values. It also ignores all inherited `PG*` variables, and `pg_dump` and `pg_restore` get an environment of their own with `SystemRoot`, `TEMP`, `TMP` and the password. This also covers the nightly backup, which Task Scheduler starts with the variables of the machine. The scripts additionally remove `DATABASE_URL`, `DATABASE_ADMIN_URL`, `NODE_OPTIONS` and all `PG*` variables from the environment of each tool they start. Without `--env-file`, as in `pnpm admin:grant` with `--env-file-if-exists=.env`, a variable that is already set wins.

Any other program that runs as `NETWORK SERVICE` on the machine can read `ayarlar.env`.

### Processes

`supervise.mjs` works as in the model: restart after 5 seconds, log `log\sunucu.log` with two files of 5 MB. It reads `ayarlar.env` before each start and runs `app/server/index.mjs`. The environment of the server contains only:

- `SystemRoot`, `TEMP`, `TMP`, `NODE_ENV=production`, `HOST=127.0.0.1`, `PORT`, `TRUSTED_PROXY_IP=127.0.0.1`, `APP_URL` (the public origin),
- the five keys of `ayarlar.env`, exactly as they are. An empty registration value closes registration, a missing one leaves it open.

`VaxenPing Sunucu` has the triggers and settings of the model. `VaxenPing Yedek` runs daily at 04:15, because VaxenDesk uses 03:30.

## Tools

ASCII messages of their own, exit code 0 or 1, and on failure one line without secrets on stderr. They take `DATABASE_URL` and `DATABASE_ADMIN_URL` from the files named with `--env-file`, and wait up to 60 seconds for a database that is still starting.

- **`setup.mjs`** creates the role and the database if they are missing and sets the password of the role to the one in `DATABASE_URL`.
- **`migrate.mjs <dir> [--pending]`** applies what is missing, in name order, and prints each name. `--pending` changes nothing and prints only the number. It takes the advisory lock 72707369 and uses the table `_prisma_migrations` with the columns of Prisma, so `prisma migrate deploy` can go on from there and the other way round. Each migration and its row are one transaction. It refuses, also with `--pending`, if a row is unfinished and not rolled back, or if the database has a migration that the package does not know.
- **`backup.mjs <gece|guncelleme> <backupDir> <pgBinDir> [logFile]`** writes `<kind>-<time>.dump` with `pg_dump -Fc`, first as a partial file, checks it with `pg_restore --list`, renames it and prints the path. It deletes old partial files of its kind before it starts, keeps the last 7 of each kind and never deletes the one it has just written. The nightly task passes `log\yedek.log`, because nobody sees its output.
- **`restore.mjs <dumpFile> <pgBinDir>`** restores as the app role into the fresh database `<name>_geri`. Then one transaction renames the current one to `<name>_eski` and the fresh one to `<name>`, and only then the replaced one is dropped. Any failure leaves the current database in place.
- **`grant-admin.mjs <username>`** is `scripts/grant-admin.mjs` of the repository.
- **`describe-settings.mjs`** prints `{"mail":bool,"registration":bool,"blocked":[...]}` for `Durum.cmd`, so that PowerShell needs no second reader for the file.

## Install and update

**Refusals before any change:** started from inside `C:\VaxenPing`, a file of the package missing or with the wrong size, Windows not 64-bit, less than 3 GB free, `C:\VaxenPing` owned by someone other than Administrators or SYSTEM, port 4100 or 5440 held by a program that is not ours, a data folder of another PostgreSQL major version, a data folder without `yonetici.env`, a service `VaxenPingDB` that does not point into `C:\VaxenPing`.

The refusals have no side effects. What can only be asked from the database comes after them, in the order below.

**First install or update.** `program\saglam.txt` decides, not the existence of `program`: the mark says that this program once passed its health check. Without the mark and without `program-eski` it is a first install, also if a cut-off one left a `program` behind.

**First install:** folders, program, `initdb`, service, setup, migrate, tasks, health, mark. It can be cut off at any point and run again from the start. If it fails, tasks, service and program are removed and `veri` stays. The next `Kur.cmd` uses what is there: an existing `ayarlar.env` is kept, an existing `veri\postgres` is used, and without `veri\postgres` the superuser gets a new password. Over kept data it takes a backup before it migrates.

**Update:**

1. Refusals, without side effects.
2. Start the database service if it does not run.
3. Repair the last update if it was cut off, with the tools of the installed program, see below.
4. Ask the new `migrate.mjs --pending`. If it refuses, for example an older package over a newer database, stop. The running server was not touched.
5. Stop the app. The tasks `VaxenPing Yedek` and `VaxenPing Veritabani` cannot start from here until the end of the update.
6. Back up (`guncelleme`) and write the path to `program\kayit-yedegi.txt`.
7. Stop the service, move `program` to `program-eski` and `program-yeni` to `program`.
8. Write `vaxenping.conf`, start the service, run setup.
9. If migrations are pending, take the trigger from the server task, write `program-eski\goc-basladi.txt`, then migrate.
10. Start the app, wait for health, write `program\saglam.txt`, delete `goc-basladi.txt` right after it, register the tasks with their triggers.

Between `goc-basladi.txt` and `saglam.txt` the server task has no trigger. After a restart of the machine in that time the site stays off until `Kur.cmd` runs again. So nobody can add data that a restore of the backup would lose.

**Health:** within 60 seconds `GET http://127.0.0.1:4100/api/health` answers 200 with `status` `ok`, and only our `node.exe` listens on the port, only on 127.0.0.1.

**Way back.** The order matters, because each step can be cut off and must be repeatable:

1. Stop the app. If `program-eski\goc-basladi.txt` exists, start the service with the program in place, restore the noted backup, then delete `goc-basladi.txt`.
2. Stop the service, move `program` to `program-yeni` and `program-eski` to `program`.
3. Start the service and the app of the old version, wait for health, tell the owner.

So the database goes back only if a migration had been started, and never twice.

**A cut-off update.** As in the model, `program-eski` beside a `program` without `saglam.txt` means unfinished. The next `Kur.cmd` starts the service and asks `migrate.mjs --pending` of the installed program. If `saglam.txt` is there, the update had succeeded, and a leftover `goc-basladi.txt` is only deleted. Only if the answer is 0 may the app pass the health check and get its mark, because the health answer does not notice a missing migration. In every other case the way back runs first. Then the normal update follows.

**Stopping the service** waits until no process from `program\postgres` is left, because a running file blocks the move of the folder. What is left after 60 seconds is ended; PostgreSQL repairs itself from its log.

## Other commands

- **`Durum.cmd`:** server, starts by itself, version, database service, answer at the public address (`/api/health`), last backup, mail set up or not, registration open or closed. A warning appears if the public name resolves to an address that is neither on this machine nor in `BLOCKED_TARGET_IPS`, because visitors could then make the server request itself.
- **`Ayarlar.cmd`:** opens `ayarlar.env` in Notepad with administrator rights, waits, sets the rights of the file again, restarts the app and checks its health. If that fails it shows the last lines of `sunucu.log` and asks to correct the file.
- **`Yonetici.cmd`:** asks for the user name and runs `grant-admin.mjs`.
- `Ayarlar.cmd` and `Yonetici.cmd` take the same lock as `Kur.cmd` and refuse while an installation or update is unfinished.
- **`Kaldir.cmd`:** as the model, and removes the service. Data is deleted only after typing SIL.

Messages are simple Turkish, as in the model. All scripts take `-Quiet`; `admin.ps1` takes `-Username`, `uninstall.ps1` takes `-DeleteData`.

## The HTTPS entry

`caddy.txt` is the finished block for the shared Caddyfile. The person who runs the machine adds it by hand, in the order of the model. It contains nothing global.

```caddyfile
PUBLIC_HOST {
	header Strict-Transport-Security "max-age=31536000"
	request_body {
		max_size 64KB
	}
	reverse_proxy 127.0.0.1:4100 {
		header_up X-Real-IP {remote_host}
	}
}
```

The build replaces `PUBLIC_HOST`. The largest list the app accepts is 100 IDs, about 4 KB. A single URL has no limit of its own, and 64 KB is far above any real one.

## Proof

- `node --test` covers the tools, the supervisor, the build helpers, the text rules, and the update logic with simulated steps that are cut off at every point.
- `tests/windowsPackage.test.mjs` runs a built package with its real programs, database and app in a temporary folder, without administrator rights. Only the service, the tasks, the owners and the `icacls` rights are replaced. It needs `TEST_WINDOWS_PACKAGE`.
- A run in Windows Sandbox without network and without clicks covers the real thing: accounts, rights, service, tasks, updates, the way back and removal. Sandbox has no VC++ runtime, so it also proves that the package brings its own. Smart App Control in the Sandbox blocks unsigned programs, with a network too. PostgreSQL 18.4 from EDB was not signed, 18.7 is, and the module `argon2` of the app is not. So the scenario turns it off inside the Sandbox before the first step, and nothing else. The code for it is only in `deploy/windows/sandbox`, refuses to run outside the Sandbox and is not in the package. The run therefore says nothing about a server with an application control policy that blocks unsigned programs: that has to be found before the installation.
- **Not proven by it:** Windows Server 2022 itself, a restart of the machine, and Caddy. These are checked by hand on the server and listed in `deploy/windows/README.md`.
