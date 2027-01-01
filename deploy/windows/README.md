# Running VaxenPing on a Windows server

For a Windows Server 2022 machine that already runs other programs. The result is one folder that brings its own Node.js and PostgreSQL and is installed with a double click. For any other machine see [Running in production](../../README.md#running-in-production).

After the installation the app answers only on the machine itself. [The HTTPS entry](#the-https-entry) is a separate step by hand. The whole way is in [First installation on the server](#first-installation-on-the-server).

## Build

On Windows x64 with Node.js `^24.15.0` or `>=26.0.0`, after `pnpm install`:

```powershell
pnpm package:server https://ping.vaxen.space --postgres C:\path\pgsql --vcruntime C:\path\Microsoft.VC143.CRT
```

| Part | What it is |
| --- | --- |
| `https://ping.vaxen.space` | The public address, as exact text without a slash at the end |
| `--postgres` | The extracted archive "binaries" of PostgreSQL 18 for Windows x64 from EDB, the folder with `bin`, `lib` and `share`. An installed PostgreSQL 18 works too |
| `--vcruntime` | A folder with `vcruntime140.dll`, `vcruntime140_1.dll` and `msvcp140.dll` from the Visual C++ redistributable, for example `VC\Redist\MSVC\<version>\x64\Microsoft.VC143.CRT` of the Visual Studio Build Tools |

The result is `release/windows-server` and the same as `release/VaxenPing-<version>.zip`. The build prints the SHA-256 of the zip. The version is the date and the commit, with `-dirty` if there were changes without a commit.

The build stops and names the missing files if the PostgreSQL folder is incomplete. It also stops if a migration has its own `BEGIN`, `COMMIT`, `END`, `ROLLBACK`, `ABORT` or `START TRANSACTION`, or uses `CONCURRENTLY`, because each migration runs in one transaction. It copies the license of Node.js if a file `LICENSE` lies next to the `node.exe` that runs the build, as in the zip archive of nodejs.org, and says so if it does not.

The package contains the `node.exe` that ran the build and the PostgreSQL of the given folder. Nothing is updated on the server by itself, so **security fixes of Node.js and PostgreSQL arrive only with a new package**. Take a new 18.x archive for it. A package with another major version of PostgreSQL cannot use the existing data.

## First installation on the server

1. Check that nothing on the machine blocks the package: see [Before the installation](#before-the-installation).
2. Add the DNS record and wait until the name resolves to the server: see [The HTTPS entry](#the-https-entry).
3. Copy the zip to the server and compare the output of `Get-FileHash <zip>` with the SHA-256 that the build printed. Unblock the zip (Properties > Unblock, or `Unblock-File <zip>`), then extract it.
4. Start `Kur.cmd`, then `Durum.cmd`. The server and the database have to run. The public address does not answer yet.
5. Back up the Caddyfile, add the block of `caddy.txt`, validate, reload, and check the other applications and `/api/health`: see [The HTTPS entry](#the-https-entry).
6. Register your own account right away and make it an admin with `Yonetici.cmd`. Until registration is closed, anyone can register.
7. Open `Ayarlar.cmd`: close registration if nobody else shall register, and set `SMTP_URL`, `MAIL_FROM` and, if `Durum.cmd` warns about it, `BLOCKED_TARGET_IPS`. See [Settings](#settings).
8. Restart the machine when the other applications allow it. `Durum.cmd` has to show a running server and database without anyone having started them, and the other applications have to answer as before.

No test covers steps 5 and 8 on the real server, so do not skip them.

## Before the installation

### Application control

Find out whether the server has an application control policy (App Control for Business, earlier called WDAC, or AppLocker) that blocks unsigned programs. The module `argon2`, which checks the passwords, is not signed, and neither were the programs of PostgreSQL 18.4 from EDB, while those of 18.7 are. So the package cannot fully run under such a policy, and no script of the package turns one off. In a PowerShell window with administrator rights on the server:

```powershell
Get-CimInstance -Namespace root\Microsoft\Windows\DeviceGuard Win32_DeviceGuard | Select-Object *CodeIntegrityPolicyEnforcementStatus
Get-AppLockerPolicy -Effective -Xml
```

`UsermodeCodeIntegrityPolicyEnforcementStatus` has to be `0` (off) or `1` (audit only), and the AppLocker policy must have no `RuleCollection` of type `Exe` or `Dll` with `EnforcementMode="Enabled"` that leaves out `C:\VaxenPing`. Otherwise ask the person who runs the machine before you install.

### Execution policy

```powershell
Get-ExecutionPolicy -List
```

`MachinePolicy` and `UserPolicy` should be `Undefined`. A group policy there takes precedence over the setting with which the `.cmd` files start their scripts, and can block them.

## Use

The files in the extracted folder. `Kur.cmd` has to be started there, the others also lie in `C:\VaxenPing` after the installation:

| File | Does |
| --- | --- |
| `Kur.cmd` | Installs to `C:\VaxenPing`, or updates what is there |
| `Durum.cmd` | Shows whether the server and the database run, the version, the answer at the public address, the last nightly backup, mail and registration |
| `Ayarlar.cmd` | Opens the settings and restarts the app |
| `Yonetici.cmd` | Makes a registered user an admin |
| `Kaldir.cmd` | Removes the program, the service and the tasks, and asks whether the data shall go too |

`Oku.txt` says the same for the owner, in Turkish. All five ask for administrator rights. The scripts behind them take `-Quiet` for a run without questions, `admin.ps1` also `-Username` and `uninstall.ps1` also `-DeleteData`.

## What it sets up

- **Folder:** `C:\VaxenPing` with `program`, `log` and `veri`, which holds the database (`postgres`), the backups (`yedek`), `ayarlar.env` and `yonetici.env`. After an update the earlier program stays in `program-eski`.
- **Service `VaxenPingDB`:** PostgreSQL on `127.0.0.1:5440`, as the account `NT SERVICE\VaxenPingDB`. Only this account, the administrators and the system can open the data folder.
- **Task `VaxenPing Sunucu`:** the app on `127.0.0.1:4100`, as `NETWORK SERVICE`, from the start of the machine and without anyone logged in. It starts the app again 5 seconds after a crash.
- **Task `VaxenPing Yedek`:** a backup each night at 04:15, as `NETWORK SERVICE`.
- **Task `VaxenPing Veritabani`:** starts the service every 5 minutes if it does not run, as the system. Windows does not do this by itself when the database process ends.
- **Rights:** `NETWORK SERVICE` can read the program and `ayarlar.env`, and write only to `log` and `veri\yedek`. Other users can only see the list of `C:\VaxenPing` and start the files in it.
- **Logs:** `log\sunucu.log` (two files of at most 5 MB), `log\yedek.log`, and those of the database in `veri\postgres\log`, one for each day of the week.

> [!IMPORTANT]
> `NETWORK SERVICE` is an account of Windows that other programs can use too. Any other program that runs as `NETWORK SERVICE` on this machine could read `veri\ayarlar.env`, and with it the password of the VaxenPing database and of the mail server.

A `NODE_OPTIONS` variable set for the whole machine reaches the nightly backup and the supervisor, the process that starts the app and keeps it running, because Node.js reads it at its own start. The app itself does not get it: the supervisor gives it only the variables it needs. All other variables that could lead to another database are ignored.

It adds no firewall rule, opens no port to the outside, changes no PATH, installs no runtime for the whole machine and touches no other program. If one of the two ports is taken, a file of the package is missing or something else is not as expected, the installation stops before it changes anything.

**Update:** extract the new package and run its `Kur.cmd`. The app stops, the database is copied to `veri\yedek\guncelleme-...`, and the new program starts and changes the database if needed. If it is not healthy within 60 seconds, the earlier program comes back, and the backup too if the database had been changed. During an update with migrations the new version already answers in these up to 60 seconds before it counts as healthy, and a failed update drops what was written in that time. An older package over a newer database is refused while the app runs on.

**An update that was cut off:** run `Kur.cmd` again. A program that has passed its health check is marked with `program\saglam.txt`. Without that mark the next run first finishes or takes back the last update. While the database is being changed, the app does not start by itself: after a restart of the machine in that time the site stays off until `Kur.cmd` has run again. So no new data can get lost when the backup comes back. A first installation that was cut off can also simply be run again.

## Settings

`Ayarlar.cmd` opens `C:\VaxenPing\veri\ayarlar.env`. Updates keep this file.

| Key | Purpose |
| --- | --- |
| `DATABASE_URL` | Written by the installation, do not change it |
| `SMTP_URL`, `MAIL_FROM` | Needed for mails, see [Mail](../../README.md#mail) |
| `BLOCKED_TARGET_IPS` | The public IP address of the server if it is not on a network card of the machine. Otherwise users could make the app request the server itself. `Durum.cmd` warns about it |
| `ALLOWED_OWN_HOSTS` | Host names of your own public sites on this server that may be monitored, separated by commas, for example `example.com,www.example.com`. Empty allows none. Read [Outgoing requests](../../docs/limits.md#outgoing-requests) before you add one. Installations from before this setting existed do not have the line, so add it yourself |
| `NUXT_PUBLIC_REGISTRATION_ENABLED` | `true` lets anyone register. Every other value, also an empty one, closes registration |

Put a value that contains `#` in double quotes. The public address and the ports belong to the package and are in `program\settings.json`, which every update replaces.

## Backups

`C:\VaxenPing\veri\yedek` keeps the last 7 nightly backups (`gece-...dump`) and the last 7 from before an update (`guncelleme-...dump`). The time in the name is UTC. Each one was checked for a readable table of contents after it was written.

> [!WARNING]
> All copies are on the same machine. If its disk fails, they are gone with the database. Copy a file to another machine regularly.

### Restoring a backup by hand

This replaces all current data. In a PowerShell window with administrator rights, with the real file name:

```powershell
Remove-Item Env:DATABASE_URL, Env:DATABASE_ADMIN_URL, Env:NODE_OPTIONS, Env:PG* -ErrorAction SilentlyContinue

$tasks = 'VaxenPing Sunucu', 'VaxenPing Yedek', 'VaxenPing Veritabani'
$program = 'C:\VaxenPing\program'
$tools = "$program\app\server\tools"
$user = '--env-file=C:\VaxenPing\veri\ayarlar.env'
$admin = '--env-file=C:\VaxenPing\veri\yonetici.env'
$file = 'C:\VaxenPing\veri\yedek\gece-2027-01-01_01-15-00.dump'

$tasks | ForEach-Object { Stop-ScheduledTask $_; Disable-ScheduledTask $_ }
Start-Service VaxenPingDB

& "$program\node.exe" $user $admin "$tools\restore.mjs" $file "$program\postgres\bin"
$LASTEXITCODE
```

Go on only if the last line is `0`. Otherwise the current data is unchanged: skip the next command and turn the tasks on again.

```powershell
& "$program\node.exe" $user "$tools\migrate.mjs" "$program\migrations"
```

This brings a backup of an older version up to date and prints the name of each migration it applied.

```powershell
$LASTEXITCODE
```

Go on only if this is `0` too. Otherwise leave the tasks off, because the app must not run on a half updated database: restore another backup, or ask for help with the message. Then:

```powershell
$tasks | ForEach-Object { Enable-ScheduledTask $_ }
Start-ScheduledTask 'VaxenPing Sunucu'
```

Check the result with `Durum.cmd`.

## The HTTPS entry

It is one more site in the Caddy that already serves the other applications on this machine. The person who runs the machine adds it by hand, and no script of this package touches it. `caddy.txt` in the package is the finished block with the host name of the build. It contains nothing global and sets `X-Real-IP`, which the app needs to tell visitors apart.

**DNS:** an A record for the host name with the public IPv4 address of the server. Add an AAAA record only if Caddy can also be reached over IPv6. The name has to lead straight to the server, without a proxy of the DNS provider in between: otherwise all visitors would share the addresses of that proxy. Wait until the name resolves, because Caddy needs it for the certificate.

**Before the change:** find out which Caddyfile the running Caddy uses, and look at its global options. `caddy reload` needs the admin endpoint, by default `localhost:2019`. With `admin off` only a restart loads the change, and that interrupts the other applications, so agree on a time first. If Caddy does not run from a Caddyfile, stop here: a reload would replace its configuration.

**Order,** in a PowerShell window, with the real path:

1. Copy the configuration: `Copy-Item C:\path\Caddyfile C:\path\Caddyfile.before-vaxenping`
2. Add the block of `caddy.txt` at the end and save. If the file is a single site without braces, put braces around that site first. A global options block at the top stays outside.
3. `caddy validate --config C:\path\Caddyfile`. On an error, put the copy back and do not reload. If the file reads environment variables, set them in this window too.
4. `caddy reload --config C:\path\Caddyfile`. If Caddy refuses the new configuration, it goes on with the old one.
5. Open the other applications first and check that they work as before.
6. Open `https://ping.vaxen.space/api/health`: status 200 and `"status":"ok"`. Then open the site itself. The first certificate can take a moment. `Durum.cmd` shows the public address too.

**The way back:** if step 5 or 6 fails, put the copy back, reload and check the other applications again.

A reload can cut open WebSocket connections of the other applications. This also holds for every later change of that Caddy.

`Kaldir.cmd` leaves the entry alone. After a removal, take the block and the DNS record out by hand, in the same order.

## Testing the package

`pnpm test` covers the scripts with stand-ins. To also test a built package with its real Node.js, PostgreSQL, app and scripts, name its folder in `TEST_WINDOWS_PACKAGE`:

```powershell
$env:TEST_WINDOWS_PACKAGE = 'release\windows-server'
node --test tests/windowsPackage.test.mjs
```

Run it in a window without administrator rights. It takes about 25 minutes and a few GB below `TEMP`, and uses free ports and a temporary folder instead of `C:\VaxenPing`. It covers installations and updates, also cut off and failing ones, the status and the removal. The Windows service, the tasks, the owners and the `icacls` rights are replaced there, because they need administrator rights. Without the variable the test is skipped.

`node deploy/windows/sandbox/run.mjs` runs the whole package in Windows Sandbox, with the real service and tasks and without a network. The Sandbox is thrown away at the end.

Windows Sandbox enforces Smart App Control, which blocks unsigned programs: the module `argon2` of the app is not signed, and neither was PostgreSQL 18.4 from EDB, while 18.7 is. So the run first turns Smart App Control off inside the Sandbox, and only there: `sandbox/app-control.ps1` refuses to run anywhere else and is not part of the package. Defender and the other protections stay on. This says nothing about the server, see [Before the installation](#before-the-installation).

## What it does not do

- It does not touch Caddy, DNS or the firewall.
- It does not copy backups to another machine.
- The real service, tasks and rights are checked only in Windows Sandbox, which is Windows 11 and not Windows Server 2022, and with Smart App Control turned off there.
- It does not run on a machine with an application control policy that blocks unsigned programs, see [Before the installation](#before-the-installation).
- It does not move the data to another major version of PostgreSQL.
- It does not update itself.
