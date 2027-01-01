$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$source = 'C:\Sinama'
$results = 'C:\Sonuc'
$root = 'C:\VaxenPing'
$program = Join-Path $root 'program'
$data = Join-Path $root 'veri'
$settingsFile = Join-Path $data 'ayarlar.env'
$adminFile = Join-Path $data 'yonetici.env'
$backups = Join-Path $data 'yedek'
$probeFolder = 'C:\Deneme'
$stateFile = Join-Path $probeFolder 'durum.json'
$stepsFile = Join-Path $probeFolder 'adimlar.json'
$ordinaryUser = 'siradan'
$taskNames = 'VaxenPing Sunucu', 'VaxenPing Yedek', 'VaxenPing Veritabani'
$userName = 'sinama'
$steps = New-Object Collections.ArrayList
$utf8 = New-Object Text.UTF8Encoding $false

. (Join-Path $PSScriptRoot 'app-control.ps1')
Assert-Sandbox

$desktop = [Environment]::GetFolderPath('Desktop')
$packages = @{
  1 = Join-Path $desktop 'paket 1 [ilk] & (kopya)'
  2 = Join-Path $desktop 'paket 2'
  3 = Join-Path $desktop 'paket 3'
}

function Assert-That([bool]$isTrue, [string]$text) {
  if (-not $isTrue) { throw $text }
}

function Get-BootTime {
  (Get-CimInstance Win32_OperatingSystem).LastBootUpTime
}

function Wait-ForQuietMinutes {
  $seconds = (Get-Date).TimeOfDay.TotalSeconds % 300
  if ($seconds -lt 5 -or $seconds -gt 30) { Start-Sleep -Seconds ((305 - [int]$seconds) % 300) }
}

function Restart-Machine([int]$stage, $before) {
  ConvertTo-Json @($steps) -Depth 5 | Set-Content -LiteralPath $stepsFile -Encoding UTF8
  ConvertTo-Json @{ stage = $stage; before = $before; bootTicks = (Get-BootTime).Ticks } -Depth 5 | Set-Content -LiteralPath $stateFile -Encoding UTF8
  Restart-Computer -Force
  Start-Sleep -Seconds 300
  throw 'The machine did not restart in 300 seconds'
}

function Save-Result([bool]$isFinished) {
  $isOk = $steps.Count -gt 0 -and @($steps | Where-Object { -not $_.ok }).Count -eq 0
  $json = [ordered]@{ finished = $isFinished; ok = $isOk; steps = @($steps) } | ConvertTo-Json -Depth 5
  [IO.File]::WriteAllText((Join-Path $results 'sonuc.json'), $json, $utf8)
}

function Invoke-Step([string]$name, [scriptblock]$work) {
  $watch = [Diagnostics.Stopwatch]::StartNew()
  try {
    $detail = (& $work | ForEach-Object { "$_" }) -join '; '
    $isOk = $true
  } catch {
    $detail = "$_ ($($_.InvocationInfo.ScriptLineNumber))"
    $isOk = $false
  }
  $steps.Add([ordered]@{ name = $name; ok = $isOk; seconds = [int]$watch.Elapsed.TotalSeconds; detail = $detail }) | Out-Null
  Save-Result $false
}

function Start-Script([string]$file, [string]$arguments) {
  $number = 1 + @(Get-ChildItem -LiteralPath $results -Filter 'kurulum-*.txt').Count
  $output = Join-Path $results "kurulum-$number.txt"
  $command = "[Console]::OutputEncoding = New-Object Text.UTF8Encoding `$false; & '$($file.Replace("'", "''"))' -Quiet $arguments; exit `$LASTEXITCODE"
  $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes("`$ProgressPreference = 'SilentlyContinue'; $command"))
  $process = Start-Process powershell.exe -PassThru -WindowStyle Hidden -RedirectStandardOutput $output -RedirectStandardError "$output.hata" `
    -ArgumentList "-NoProfile -ExecutionPolicy Bypass -OutputFormat Text -EncodedCommand $encoded"
  $process.Handle | Out-Null
  [pscustomobject]@{ Process = $process; Output = $output }
}

function Stop-Script($process) {
  try { $process.Kill() } catch { if (-not $process.WaitForExit(30000)) { throw } }
}

function Stop-ById([int]$id, [string]$what) {
  Assert-That ($id -gt 0) "$what does not run"
  Assert-That ($null -ne (Get-Process -Id $id -ErrorAction SilentlyContinue)) "$what had ended by itself before it was killed"
  Stop-Process -Id $id -Force -ErrorAction SilentlyContinue
  Wait-For 30 "The end of $what" { -not (Get-Process -Id $id -ErrorAction SilentlyContinue) } | Out-Null
}

function Get-Account($process) {
  try { "$($process.Name) $((Invoke-CimMethod $process -MethodName GetOwnerSid).Sid)" } catch {
    if (Get-Process -Id $process.ProcessId -ErrorAction SilentlyContinue) { throw }
  }
}

function Invoke-Script([string]$file, [string]$arguments) {
  $run = Start-Script $file $arguments
  if (-not $run.Process.WaitForExit(900000)) {
    Stop-Script $run.Process
    throw "$file did not end"
  }
  [pscustomobject]@{ ExitCode = $run.Process.ExitCode; Text = [IO.File]::ReadAllText($run.Output) }
}

function Install-Package([int]$number, [int]$expected) {
  $result = Invoke-Script (Join-Path $packages[$number] 'program\install.ps1')
  Assert-That ($result.ExitCode -eq $expected) "install.ps1 of package $number ended with $($result.ExitCode): $($result.Text)"
  $result.Text
}

function Test-Health {
  try { (Invoke-RestMethod 'http://127.0.0.1:4100/api/health' -TimeoutSec 5).status -eq 'ok' } catch { $false }
}

function Wait-For([int]$seconds, [string]$text, [scriptblock]$condition) {
  $watch = [Diagnostics.Stopwatch]::StartNew()
  while (-not (& $condition)) {
    if ($watch.Elapsed.TotalSeconds -gt $seconds) { throw "$text did not happen in $seconds seconds" }
    Start-Sleep -Milliseconds 500
  }
  "$text after $([int]$watch.Elapsed.TotalSeconds) s"
}

function Get-InstalledVersion {
  (Get-Content -LiteralPath (Join-Path $program 'settings.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
}

function Get-PackageVersion([int]$number) {
  (Get-Content -LiteralPath (Join-Path $packages[$number] 'program\settings.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
}

function Get-Node([string]$script) {
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
    Where-Object { $_.CommandLine -like "*$script*" -and $_.ExecutablePath -eq (Join-Path $program 'node.exe') } |
    Select-Object -First 1
}

function Get-AppId {
  [int](Get-Node 'index.mjs').ProcessId
}

function Assert-StartedByBoot([string]$what, [datetime]$boot, [datetime]$start) {
  $minutes = 5 * [Math]::Floor($boot.TimeOfDay.TotalMinutes / 5) + 5
  $boundary = $boot.Date.AddMinutes($minutes)
  $times = "Windows started at $($boot.ToString('HH:mm:ss')), $what at $($start.ToString('HH:mm:ss')), the first 5-minute trigger was due at $($boundary.ToString('HH:mm:ss'))"
  Assert-That ($start -ge $boot) "$what is older than the start of Windows. $times"
  if ($start -lt $boundary) { return "$what was started by the boot. $times" }
  if (($boundary - $boot).TotalSeconds -ge 120) { throw "$what was not started by the boot. $times" }
  throw "NOT DECIDED, this is no proof of a failure: the boot or the 5-minute trigger can have started $what. $times"
}

function Read-Shared([string]$file) {
  $stream = New-Object IO.FileStream $file, 'Open', 'Read', 'ReadWrite, Delete'
  try { (New-Object IO.StreamReader $stream).ReadToEnd() } finally { $stream.Dispose() }
}

function Get-Password([string]$file) {
  if ([IO.File]::ReadAllText($file) -notmatch '://\w+:([0-9a-f]{64})@') { throw "There is no password in $file" }
  $Matches[1]
}

function Invoke-Sql([string]$sql, [switch]$Admin) {
  $file = Join-Path $probeFolder 'query.sql'
  [IO.File]::WriteAllText($file, $sql, $utf8)
  $env:PGPASSWORD = Get-Password $(if ($Admin) { $adminFile } else { $settingsFile })
  $env:PGCONNECT_TIMEOUT = '10'
  $env:PGOPTIONS = '-c statement_timeout=30s'
  $user = if ($Admin) { 'postgres' } else { 'vaxenping' }
  try {
    $answer = & (Join-Path $program 'postgres\bin\psql.exe') -X -q -A -t -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 5440 -U $user -d vaxenping -f $file
    if ($LASTEXITCODE -ne 0) { throw "psql ended with $LASTEXITCODE" }
    "$answer".Trim()
  } finally {
    Remove-Item Env:PGPASSWORD, Env:PGCONNECT_TIMEOUT, Env:PGOPTIONS
  }
}

function Assert-UserIsThere {
  Assert-That ((Invoke-Sql "SELECT count(*) FROM `"User`" WHERE username = '$userName'") -eq '1') 'The user is gone'
}

function Test-UserIsDeleted {
  try { (Invoke-Sql "SELECT count(*) FROM `"User`" WHERE username = '$userName'") -eq '0' } catch { $false }
}

function Get-Sids([string]$path) {
  $rules = (Get-Acl -LiteralPath $path).GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])
  (@($rules | ForEach-Object { $_.IdentityReference.Value }) | Sort-Object -Unique) -join ' '
}

function Test-ReadAs([string]$account, [string]$file) {
  $name = "Deneme $([Guid]::NewGuid())"
  $answer = Join-Path $probeFolder "$([Guid]::NewGuid()).txt"
  $command = "try { [IO.File]::OpenRead('$file').Close(); `$text = 'read' } catch { `$text = `$_.Exception.InnerException.GetType().Name }; [IO.File]::WriteAllText('$answer', `$text)"
  $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($command))
  $action = New-ScheduledTaskAction -Execute powershell.exe -Argument "-NoProfile -NonInteractive -EncodedCommand $encoded"
  Register-ScheduledTask -TaskName $name -Action $action -Principal (New-ScheduledTaskPrincipal -UserId $account -LogonType ServiceAccount) `
    -Settings (New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries) | Out-Null
  try {
    Start-ScheduledTask -TaskName $name
    Wait-For 60 'The answer of the task' { (Test-Path -LiteralPath $answer) -and (Get-Item -LiteralPath $answer).Length -gt 0 } | Out-Null
    [IO.File]::ReadAllText($answer)
  } finally {
    Unregister-ScheduledTask -TaskName $name -Confirm:$false
  }
}

function Initialize-OrdinaryUser {
  $script:userSecret = ConvertTo-SecureString "Aa1-$([Guid]::NewGuid())" -AsPlainText -Force
  if (Get-LocalUser -Name $ordinaryUser -ErrorAction SilentlyContinue) { Remove-LocalUser -Name $ordinaryUser }
  New-LocalUser -Name $ordinaryUser -Password $script:userSecret | Out-Null
  Add-LocalGroupMember -SID 'S-1-5-32-545' -Member $ordinaryUser
}

function Test-ReadAsOrdinaryUser([string]$file) {
  $answer = Join-Path $probeFolder "$([Guid]::NewGuid()).txt"
  $command = "try { [IO.File]::OpenRead('$file').Close(); `$text = 'read' } catch { `$text = `$_.Exception.InnerException.GetType().Name }; [IO.File]::WriteAllText('$answer', `$text)"
  $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($command))
  Start-Process powershell.exe -Credential (New-Object Management.Automation.PSCredential $ordinaryUser, $script:userSecret) -WorkingDirectory $probeFolder `
    -ArgumentList "-NoProfile -NonInteractive -EncodedCommand $encoded"
  Wait-For 60 'The answer of the user' { (Test-Path -LiteralPath $answer) -and (Get-Item -LiteralPath $answer).Length -gt 0 } | Out-Null
  [IO.File]::ReadAllText($answer)
}

function Test-ReadAsDatabase([string]$file) {
  Invoke-Sql -Admin "CREATE FUNCTION pg_temp.try_read(path text) RETURNS text LANGUAGE plpgsql AS `$`$ BEGIN PERFORM pg_read_file(path); RETURN 'read'; EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE; END `$`$;
SELECT pg_temp.try_read('$($file.Replace('\', '/'))');"
}

function Assert-OnlyLocal {
  $own = @(Get-Process | Where-Object { $_.Path -like "$program\*" } | ForEach-Object { $_.Id })
  $listeners = @(Get-NetTCPConnection -State Listen | Where-Object { $own -contains $_.OwningProcess })
  $seen = (@($listeners | ForEach-Object { "$($_.LocalAddress):$($_.LocalPort)" }) | Sort-Object -Unique) -join ' '
  Assert-That ($seen -eq '127.0.0.1:4100 127.0.0.1:5440') "The listeners are $seen"
}

function Assert-FilesArrived([int]$number) {
  $lines = [IO.File]::ReadAllLines((Join-Path $packages[$number] 'program\dosyalar.txt')) | Where-Object { $_ -match ' program\\' }
  foreach ($line in $lines) {
    $size, $name = $line -split ' ', 2
    $file = [IO.FileInfo](Join-Path $root $name)
    Assert-That ($file.Exists -and $file.Length -eq $size) "$name did not arrive"
  }
  "$(@($lines).Count) files"
}

function Assert-NoSecret {
  $secrets = (Get-Password $settingsFile), (Get-Password $adminFile)
  $texts = @{}
  foreach ($file in @(Get-ChildItem -LiteralPath (Join-Path $root 'log'), (Join-Path $data 'postgres\log'), $results -File -Recurse)) {
    $texts[$file.FullName] = Read-Shared $file.FullName
  }
  foreach ($name in $taskNames) { $texts[$name] = Export-ScheduledTask -TaskName $name }
  $texts['schtasks'] = (& "$env:SystemRoot\System32\schtasks.exe" /query /v /fo list) -join "`n"
  $texts['service'] = (& "$env:SystemRoot\System32\sc.exe" qc VaxenPingDB) -join "`n"
  $commands = @(Get-WinEvent -FilterHashtable @{ LogName = 'Security'; Id = 4688 } | ForEach-Object { "$($_.Properties[8].Value)" })
  $texts['command lines'] = $commands -join "`n"
  foreach ($word in 'initdb', 'setup.mjs', 'migrate.mjs', 'psql') {
    Assert-That $texts['command lines'].Contains($word) "No command line of $word was recorded"
  }
  foreach ($name in $texts.Keys) {
    foreach ($secret in $secrets) { Assert-That (-not "$($texts[$name])".Contains($secret)) "A password is in $name" }
  }
  "$($texts.Count) texts, $($commands.Count) command lines"
}

function Measure-Downtime([scriptblock]$work) {
  $file = Join-Path $probeFolder 'sonda.txt'
  $stop = Join-Path $probeFolder 'dur.txt'
  Remove-Item -LiteralPath $file, $stop -ErrorAction SilentlyContinue
  $command = "`$last = `$null; `$longest = 0
while (-not (Test-Path '$stop')) {
  try { `$request = [Net.WebRequest]::Create('http://127.0.0.1:4100/api/health'); `$request.Proxy = `$null; `$request.Timeout = 3000; `$request.GetResponse().Close(); `$isUp = `$true } catch { `$isUp = `$false }
  `$now = Get-Date
  if (`$isUp) { if (`$last) { `$longest = [Math]::Max(`$longest, (`$now - `$last).TotalSeconds) }; `$last = `$now }
  Start-Sleep -Milliseconds 200
}
[IO.File]::WriteAllText('$file', [Math]::Round(`$longest, 1).ToString([Globalization.CultureInfo]::InvariantCulture))"
  $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($command))
  Start-Process powershell.exe -WindowStyle Hidden -ArgumentList "-NoProfile -EncodedCommand $encoded"
  Start-Sleep -Seconds 3
  $watch = [Diagnostics.Stopwatch]::StartNew()
  try { & $work | Out-Null } finally {
    $seconds = [int]$watch.Elapsed.TotalSeconds
    Start-Sleep -Seconds 2
    [IO.File]::WriteAllText($stop, '')
  }
  Wait-For 20 'The measurement' { Test-Path -LiteralPath $file } | Out-Null
  "Took $seconds s, site down for $([IO.File]::ReadAllText($file)) s"
}

function Read-Load {
  foreach ($name in 'node', 'postgres') {
    $processes = @(Get-Process -Name $name -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$program\*" })
    [pscustomobject]@{
      Name = $name
      Count = $processes.Count
      Cpu = ($processes | ForEach-Object { $_.TotalProcessorTime.TotalSeconds } | Measure-Object -Sum).Sum
      Working = ($processes | Measure-Object WorkingSet64 -Sum).Sum / 1MB
      Private = ($processes | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB
    }
  }
}

function Measure-Idle {
  Start-Sleep -Seconds 60
  $first = @(Read-Load)
  Start-Sleep -Seconds 120
  $second = @(Read-Load)
  foreach ($index in 0, 1) {
    Assert-That ($first[$index].Count -gt 0 -and $second[$index].Count -gt 0) "No process of $($first[$index].Name) runs"
    $cpu = ($second[$index].Cpu - $first[$index].Cpu) / 120 * 100
    '{0}: {1} processes, {2:N0} MB working set, {3:N0} MB private, {4:N2} % of one core' -f $second[$index].Name, $second[$index].Count, $second[$index].Working, $second[$index].Private, $cpu
  }
}

function Assert-AllRefuse([string]$what) {
  foreach ($script in 'install.ps1', 'status.ps1', 'settings.ps1', 'admin.ps1 -Username kimse', 'uninstall.ps1 -DeleteData') {
    $name, $arguments = $script -split ' ', 2
    $answer = Invoke-Script (Join-Path $packages[1] "program\$name") $arguments
    Assert-That ($answer.ExitCode -eq 1 -and $answer.Text -match '[Hh]içbir şey değiştirilmedi') "$name accepted $what"
  }
}

function Set-Setting([string]$name, [string]$value) {
  $text = [IO.File]::ReadAllText($settingsFile) -replace "(?m)^$name=[^\r\n]*", "$name=$value"
  [IO.File]::WriteAllText($settingsFile, $text, $utf8)
}

function Get-MachineState {
  $rules = Get-NetFirewallRule | Where-Object { -not $_.Owner } | ForEach-Object { "$($_.Name)|$($_.Enabled)|$($_.Direction)|$($_.Action)" } | Sort-Object
  [pscustomobject]@{ Rules = @($rules); Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') }
}

function Save-Logs {
  foreach ($part in @{ From = (Join-Path $root 'log'); To = 'log' }, @{ From = (Join-Path $data 'postgres\log'); To = 'postgres-log' }) {
    try {
      $files = @(Get-ChildItem -LiteralPath $part.From -File)
      $target = Join-Path $results $part.To
      New-Item -ItemType Directory -Force $target | Out-Null
    } catch { continue }
    foreach ($file in $files) {
      try { [IO.File]::WriteAllText((Join-Path $target $file.Name), (Read-Shared $file.FullName), $utf8) } catch { continue }
    }
  }
}

function Assert-Removed {
  foreach ($name in $taskNames) {
    Assert-That ($null -eq (Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue)) "The task $name is still there"
  }
  Assert-That ($null -eq (Get-Service VaxenPingDB -ErrorAction SilentlyContinue)) 'The service is still there'
  foreach ($name in 'program', 'program-eski', 'program-yeni') {
    Assert-That (-not (Test-Path -LiteralPath (Join-Path $root $name))) "$name is still there"
  }
}

function Initialize-Machine {
  foreach ($number in 1, 2, 3) {
    Copy-Item -LiteralPath (Join-Path $source "paket$number") -Destination $packages[$number] -Recurse
  }
  New-Item -ItemType Directory $probeFolder | Out-Null
  & "$env:SystemRoot\System32\icacls.exe" $probeFolder /grant '*S-1-1-0:(OI)(CI)M' /Q | Out-Null
  foreach ($name in 'DATABASE_URL', 'DATABASE_ADMIN_URL') {
    [Environment]::SetEnvironmentVariable($name, 'postgresql://outer:outer@127.0.0.1:1/outer', 'Machine')
  }
  [Environment]::SetEnvironmentVariable('PGHOST', '127.0.0.2', 'Machine')
  & "$env:SystemRoot\System32\auditpol.exe" /set '/subcategory:{0CCE922B-69AE-11D9-BED3-505054503030}' /success:enable | Out-Null
  & "$env:SystemRoot\System32\wevtutil.exe" sl Security /ms:268435456
  $policy = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System\Audit'
  New-Item -Path $policy -Force | Out-Null
  Set-ItemProperty -Path $policy -Name ProcessCreationIncludeCmdLine_Enabled -Value 1 -Type DWord
}

function Read-EarlierSteps {
  $earlier = Get-Content -LiteralPath $stepsFile -Raw -Encoding UTF8 | ConvertFrom-Json
  foreach ($step in $earlier) { $steps.Add($step) | Out-Null }
}

function Stop-SmartAppControl {
  $postgres = Join-Path $packages[1] 'program\postgres\bin\postgres.exe'
  Invoke-Step 'Smart App Control is turned off in this Sandbox' {
    $before = (Read-SmartAppControl $postgres).Text
    $answer = Disable-SmartAppControl
    $after = Read-SmartAppControl $postgres
    $text = "Before: $before. $answer. After: $($after.Text)"
    Assert-That $after.IsOff $text
    $text
  }
}

function Assert-NoSmartAppControl {
  Invoke-Step 'Smart App Control is still off after a restart' {
    $state = Read-SmartAppControl (Join-Path $packages[1] 'program\postgres\bin\postgres.exe')
    Assert-That $state.IsOff $state.Text
    $state.Text
  }
  if (-not $steps[-1].ok) { throw 'Nothing else can be checked while Smart App Control is on' }
}

$installer = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$system = 'S-1-5-18'
$administrators = 'S-1-5-32-544'
$network = 'S-1-5-20'

function Invoke-FirstSteps {
  Initialize-OrdinaryUser
  Invoke-Step '0 Foreign folders' {
    $foreign = 'C:\Yabanci'
    New-Item -ItemType Directory (Join-Path $foreign 'program'), (Join-Path $foreign 'veri') | Out-Null
    [IO.File]::WriteAllText((Join-Path $foreign 'program\settings.json'), '{}')
    New-Item -ItemType Junction -Path $root -Target $foreign | Out-Null
    try { Assert-AllRefuse 'a junction' } finally { [IO.Directory]::Delete($root) }
    Assert-That (@(Get-ChildItem -LiteralPath $foreign -Recurse).Count -eq 3) 'The foreign folder has changed'
    New-Item -ItemType Directory $root | Out-Null
    & "$env:SystemRoot\System32\icacls.exe" $root /setowner $ordinaryUser /Q | Out-Null
    try { Assert-AllRefuse 'a folder of an ordinary user' } finally { [IO.Directory]::Delete($root) }
  }

  Invoke-Step '1 First install' {
    Assert-That (-not (Test-Path -LiteralPath "$env:SystemRoot\System32\vcruntime140.dll")) 'This machine has its own VC++ runtime, so nothing is proven'
    Install-Package 1 0 | Out-Null
    Assert-That (Test-Health) 'Not healthy'
    Assert-OnlyLocal
    Assert-FilesArrived 1
    Start-Sleep -Seconds 10
    Assert-That ((Get-ScheduledTask -TaskName 'VaxenPing Sunucu').State -eq 'Running') 'The task of the server does not run'
    Assert-That (@(Get-CimInstance Win32_Process -Filter "Name='node.exe'").Count -eq 2) 'There is not exactly one supervisor and one app'
    Get-InstalledVersion
  }

  if (-not $steps[-1].ok) { throw 'Nothing else can be checked without an installation' }

  Invoke-Step '2 Accounts and rights' {
    "$(& "$env:SystemRoot\System32\sc.exe" showsid VaxenPingDB)" -match 'S-1-5-80-[\d-]+' | Out-Null
    $service = $Matches[0]
    $accounts = Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -like "$program\*" } | ForEach-Object { Get-Account $_ } | Sort-Object -Unique
    foreach ($expected in "node.exe $network", "postgres.exe $service", "pg_ctl.exe $service") {
      Assert-That ($accounts -contains $expected) "$expected is missing in $($accounts -join ', ')"
    }
    Assert-That (@($accounts).Count -eq 3) "Other accounts: $($accounts -join ', ')"
    $rights = [ordered]@{
      '' = $system, $administrators, $network, 'S-1-5-32-545'
      'Durum.cmd' = $system, $administrators, $network, 'S-1-5-32-545'
      'program' = $system, $administrators, $network
      'program\node.exe' = $system, $administrators, $network
      'program\postgres' = $system, $administrators, $network, $service
      'program\postgres\bin\postgres.exe' = $system, $administrators, $network, $service
      'veri' = $system, $administrators
      'veri\postgres' = $system, $administrators, $service
      'veri\postgres\PG_VERSION' = $system, $administrators, $service
      'veri\yedek' = $system, $administrators, $network
      'veri\ayarlar.env' = $system, $administrators, $network
      'veri\yonetici.env' = $system, $administrators
      'log' = $system, $administrators, $network
    }
    foreach ($name in $rights.Keys) {
      $expected = ($rights[$name] | Sort-Object -Unique) -join ' '
      $actual = Get-Sids (Join-Path $root $name)
      Assert-That ($actual -eq $expected) "$name has $actual instead of $expected"
    }
    foreach ($item in @(Get-Item -LiteralPath $root) + @(Get-ChildItem -LiteralPath $root -Recurse -Force)) {
      $acl = Get-Acl -LiteralPath $item.FullName -ErrorAction SilentlyContinue
      if (-not $acl) { continue }
      $sids = @($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value)
      $sids += $acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]) | ForEach-Object { $_.IdentityReference.Value }
      Assert-That ($sids -notcontains $installer) "The installing user has rights on $($item.FullName)"
    }
    Assert-That ((Test-ReadAs $network $settingsFile) -eq 'read') 'The app cannot read its settings'
    foreach ($account in 'S-1-5-19', $network) {
      foreach ($file in $adminFile, (Join-Path $data 'postgres\PG_VERSION')) {
        $answer = Test-ReadAs $account $file
        Assert-That ($answer -eq 'UnauthorizedAccessException') "$account and ${file}: $answer"
      }
    }
    $answer = Test-ReadAs 'S-1-5-19' $settingsFile
    Assert-That ($answer -eq 'UnauthorizedAccessException') "LOCAL SERVICE and ayarlar.env: $answer"
    Assert-That ((Test-ReadAsOrdinaryUser (Join-Path $root 'Durum.cmd')) -eq 'read') 'An ordinary user cannot read Durum.cmd'
    foreach ($file in $settingsFile, $adminFile) {
      $answer = Test-ReadAsOrdinaryUser $file
      Assert-That ($answer -eq 'UnauthorizedAccessException') "An ordinary user and ${file}: $answer"
    }
    Assert-That ((Test-ReadAsDatabase (Join-Path $data 'postgres\PG_VERSION')) -eq 'read') 'The database cannot read its own file'
    foreach ($file in $settingsFile, $adminFile) {
      $answer = Test-ReadAsDatabase $file
      Assert-That ($answer -eq '42501') "The database and ${file}: $answer"
    }
    $failure = "$(& "$env:SystemRoot\System32\sc.exe" qfailure VaxenPingDB)"
    foreach ($number in '86400', '5000', '30000', '60000') {
      Assert-That ($failure -match "\b$number\b") "sc.exe qfailure does not show $number"
    }
    $flag = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Services\VaxenPingDB').FailureActionsOnNonCrashFailures
    Assert-That ($flag -eq 1) 'The failure flag is not set'
  }

  Invoke-Step '4 Status' {
    $status = Invoke-Script (Join-Path $program 'status.ps1')
    Assert-That ($status.ExitCode -eq 0) "Exit code $($status.ExitCode)"
    foreach ($text in (Get-PackageVersion 1), 'açık, herkes', 'ayarlanmadı') {
      Assert-That ($status.Text.Contains($text)) "The status does not say $text"
    }
  }

  Invoke-Step '5 Administrator' {
    Invoke-Sql "INSERT INTO `"User`" (id, username, email, `"passwordHash`", `"updatedAt`") VALUES ('sinama-1', '$userName', 'sinama@example.com', 'x', now())" | Out-Null
    $script = Join-Path $program 'admin.ps1'
    Assert-That ((Invoke-Script $script "-Username $userName").ExitCode -eq 0) 'The user was not accepted'
    Assert-That ((Invoke-Sql "SELECT role FROM `"User`" WHERE username = '$userName'") -eq 'ADMIN') 'The user is no administrator'
    $unknown = Invoke-Script $script '-Username kimse'
    Assert-That ($unknown.ExitCode -eq 1 -and $unknown.Text.Contains('kayıt ol')) 'An unknown user gets no clear answer'
  }

  Invoke-Step '6 The app and the supervisor end' {
    $app = Get-AppId
    Stop-ById $app 'the app'
    Wait-For 30 'A new app' { $now = Get-AppId; $now -and $now -ne $app -and (Test-Health) }
    $supervisor = (Get-Node 'supervise.mjs').ProcessId
    $app = Get-AppId
    Stop-ById $supervisor 'the supervisor'
    Wait-For 360 'A new supervisor' {
      $now = Get-Node 'supervise.mjs'
      $newApp = Get-AppId
      $now -and $now.ProcessId -ne $supervisor -and $newApp -and $newApp -ne $app -and (Test-Health)
    }
  }

  Invoke-Step '6b The task is registered again while it runs' {
    $name = 'VaxenPing Sunucu'
    $app = Get-AppId
    $supervisor = (Get-Node 'supervise.mjs').ProcessId
    Assert-That ((Get-ScheduledTask -TaskName $name).State -eq 'Running') 'The task of the server does not run'
    Register-ScheduledTask -TaskName $name -Xml (Export-ScheduledTask -TaskName $name) -Force | Out-Null
    Start-Sleep -Seconds 10
    Assert-That ((Get-ScheduledTask -TaskName $name).State -eq 'Running') 'The task of the server was ended'
    Assert-That ((Get-AppId) -eq $app -and (Get-Node 'supervise.mjs').ProcessId -eq $supervisor) 'The server was restarted'
    Assert-That (Test-Health) 'Not healthy'
    Stop-ScheduledTask -TaskName $name
    Wait-For 30 'The end of the supervisor' { -not (Get-Node 'supervise.mjs') }
    try { Wait-For 30 'The end of the app' { (Get-AppId) -eq 0 } } catch { throw "Failure of the product, the app stays after its supervisor has ended: $_" }
    Start-ScheduledTask -TaskName $name
    Wait-For 60 'The server' { Test-Health }
  }

  Invoke-Step '7 The database ends' {
    $app = Get-AppId
    $database = [int](Read-Shared (Join-Path $data 'postgres\postmaster.pid')).Split("`n")[0].Trim()
    Assert-That ((Get-Process -Id $database).Name -eq 'postgres') 'This is not the database'
    Stop-ById $database 'the database'
    Wait-For 360 'A new database' {
      $now = Get-NetTCPConnection -State Listen -LocalPort 5440 -ErrorAction SilentlyContinue | Select-Object -First 1
      $now -and $now.OwningProcess -ne $database -and (Get-Service VaxenPingDB).Status -eq 'Running' -and (Test-Health)
    }
    Assert-That ((Get-AppId) -eq $app) 'The app was restarted'
  }

  Invoke-Step '8 Nightly backup' {
    $file = Join-Path $root 'log\yedek.log'
    $length = if (Test-Path -LiteralPath $file) { (Read-Shared $file).Length } else { 0 }
    $old = @(Get-ChildItem -LiteralPath $backups -Filter 'gece-*.dump' | ForEach-Object { $_.Name })
    Start-ScheduledTask -TaskName 'VaxenPing Yedek'
    Wait-For 120 'The backup' { @(Get-ChildItem -LiteralPath $backups -Filter 'gece-*.dump' | Where-Object { $old -notcontains $_.Name }).Count -gt 0 }
    Wait-For 30 'The line "Backup written and checked" in yedek.log' {
      (Test-Path -LiteralPath $file) -and (Read-Shared $file).Substring($length).Contains('Backup written and checked: ')
    }
  }

  Invoke-Step '8a Set up to start with Windows' {
    $task = Get-ScheduledTask -TaskName 'VaxenPing Sunucu'
    $boots = @($task.Triggers | Where-Object { $_.CimClass.CimClassName -eq 'MSFT_TaskBootTrigger' -and $_.Enabled })
    Assert-That ($task.Settings.Enabled -and $boots.Count -eq 1) 'The task of the server has no trigger for the start of Windows'
    $mode = (Get-CimInstance Win32_Service -Filter "Name='VaxenPingDB'").StartMode
    Assert-That ($mode -eq 'Auto') "The start mode of the service is $mode"
  }
}

function Invoke-LastSteps($before, [long]$bootTicks) {
  Invoke-Step '8b Restart of the machine' {
    $boot = Get-BootTime
    Assert-That (($boot - [datetime]$bootTicks).TotalSeconds -gt 60) "Windows did not restart, it runs since $boot"
    Assert-That ($env:DATABASE_URL -like '*outer*') 'The variable of the machine is missing'
    Wait-For 120 'Healthy' { Test-Health } | Out-Null
    Assert-OnlyLocal
    Assert-UserIsThere
    "Healthy at the latest $([int]((Get-Date) - $boot).TotalSeconds) s after the start of Windows, system locale $((Get-WinSystemLocale).Name)"
  }

  Invoke-Step '8b The server starts with Windows' {
    Assert-StartedByBoot 'the supervisor' (Get-BootTime) (Get-Node 'supervise.mjs').CreationDate
  }

  Invoke-Step '8b The database starts with Windows' {
    $service = Get-CimInstance Win32_Service -Filter "Name='VaxenPingDB'"
    Assert-StartedByBoot 'the database' (Get-BootTime) (Get-CimInstance Win32_Process -Filter "ProcessId=$($service.ProcessId)").CreationDate
  }

  Invoke-Step '8c Idle' { Measure-Idle }

  Invoke-Step '3 No secrets' { Assert-NoSecret }

  Invoke-Step '9 Update' {
    Measure-Downtime { Install-Package 2 0 }
    Assert-That ((Get-InstalledVersion) -eq (Get-PackageVersion 2)) 'The version is not the new one'
    Assert-That ((Invoke-Sql "SELECT to_regclass('`"SandboxProbe`"') IS NOT NULL") -eq 't') 'The migration is missing'
    Assert-UserIsThere
    Assert-That (@(Get-ChildItem -LiteralPath $backups -Filter 'guncelleme-*.dump').Count -gt 0) 'There is no backup'
  }

  Invoke-Step '10 An older package' {
    $app = Get-AppId
    $text = Install-Package 1 1
    Assert-That $text.Contains('daha eski bir paket') "The package was refused for another reason: $text"
    Assert-That ($text -match 'The database has the migration \S+, which this version does not know') "The reason is missing: $text"
    Assert-That ((Get-AppId) -eq $app) 'The app was restarted'
    Assert-That ((Get-InstalledVersion) -eq (Get-PackageVersion 2)) 'The version has changed'
    Assert-That (Test-Health) 'Not healthy'
  }

  Invoke-Step '11 A bad update' {
    Measure-Downtime { $script:badUpdate = Install-Package 3 1 }
    foreach ($sentence in 'Yeni sunucu sağlıklı çalışmadı', 'Eski sürüm yeniden çalışıyor') {
      Assert-That $script:badUpdate.Contains($sentence) "The update did not say '$sentence': $script:badUpdate"
    }
    Assert-That ((Get-InstalledVersion) -eq (Get-PackageVersion 2)) 'The old version is not back'
    Assert-That (Test-Health) 'Not healthy'
    Assert-UserIsThere
  }

  Invoke-Step '12 A cut-off update' {
    $mark = Join-Path $root 'program-eski\goc-basladi.txt'
    $run = Start-Script (Join-Path $packages[3] 'program\install.ps1')
    try {
      Wait-For 300 'The start of the migration' {
        if ($run.Process.HasExited) { throw 'The update ended before it could be cut off' }
        Test-Path -LiteralPath $mark
      }
      Wait-For 50 'The deletion by the migration' { Test-UserIsDeleted }
    } finally {
      Stop-Script $run.Process
      $run.Process.WaitForExit(30000) | Out-Null
    }
    Assert-That (Test-Path -LiteralPath $mark) 'The update had already gone back'
    Assert-That (Test-UserIsDeleted) 'The user was there before the restore'
    $triggers = @((Get-ScheduledTask -TaskName 'VaxenPing Sunucu').Triggers | Where-Object { $_ })
    Assert-That ($triggers.Count -eq 0) 'The server could start by itself'
    Install-Package 2 0 | Out-Null
    Assert-That (Test-Health) 'Not healthy'
    Assert-UserIsThere
  }

  Invoke-Step '13 Settings' {
    $script = Join-Path $program 'settings.ps1'
    Set-Setting 'NUXT_PUBLIC_REGISTRATION_ENABLED' ''
    Assert-That ((Invoke-Script $script).ExitCode -eq 0) 'The empty registration value was not accepted'
    Assert-That ((Invoke-Script (Join-Path $program 'status.ps1')).Text.Contains('kapalı')) 'The registration is not closed'
    Set-Setting 'BLOCKED_TARGET_IPS' 'x'
    $wrong = Invoke-Script $script
    Assert-That ($wrong.ExitCode -eq 1 -and $wrong.Text.Contains('Sunucu bu ayarlarla açılmadı')) "The wrong address got the answer $($wrong.Text)"
    Set-Setting 'BLOCKED_TARGET_IPS' '203.0.113.10'
    Assert-That ((Invoke-Script $script).ExitCode -eq 0) 'The corrected address was not accepted'
  }

  Invoke-Step '14 Removal and new install' {
    $settings = [IO.File]::ReadAllText($settingsFile)
    Assert-That ((Invoke-Script (Join-Path $program 'uninstall.ps1')).ExitCode -eq 0) 'The removal failed'
    Assert-Removed
    Assert-That (Test-Path -LiteralPath (Join-Path $data 'postgres\PG_VERSION')) 'The data is gone'
    Install-Package 2 0 | Out-Null
    Assert-UserIsThere
    Assert-That ([IO.File]::ReadAllText($settingsFile) -ceq $settings) 'The settings have changed'
  }

  Invoke-Step '14b Still no secrets' { Assert-NoSecret }

  Save-Logs

  Invoke-Step '15 Removal with the data' {
    Assert-That ((Invoke-Script (Join-Path $program 'uninstall.ps1') '-DeleteData').ExitCode -eq 0) 'The removal failed'
    Assert-Removed
    Assert-That (-not (Test-Path -LiteralPath $root)) "$root is still there"
  }

  Invoke-Step '16 Nothing else changed' {
    $after = Get-MachineState
    $difference = @(Compare-Object $before.Rules $after.Rules | ForEach-Object { "$($_.SideIndicator) $($_.InputObject)" })
    Assert-That ($difference.Count -eq 0) "Firewall: $($difference -join ', ')"
    Assert-That ($before.Path -ceq $after.Path) 'The PATH has changed'
  }
}

try {
  if (-not (Test-Path -LiteralPath $stateFile)) {
    Initialize-Machine
    Stop-SmartAppControl
    Restart-Machine 2
  }
  $state = Get-Content -LiteralPath $stateFile -Raw -Encoding UTF8 | ConvertFrom-Json
  Read-EarlierSteps
  if ($state.stage -eq 2) {
    Assert-NoSmartAppControl
    $before = Get-MachineState
    Invoke-FirstSteps
    Wait-ForQuietMinutes
    Restart-Machine 3 $before
  }
  Invoke-LastSteps $state.before $state.bootTicks
} catch {
  $steps.Add([ordered]@{ name = 'The scenario itself'; ok = $false; seconds = 0; detail = "$_" }) | Out-Null
} finally {
  Save-Logs
  Save-Result $true
  Stop-Computer -Force
}
