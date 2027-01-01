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
$taskNames = 'VaxenPing Sunucu', 'VaxenPing Yedek', 'VaxenPing Veritabani'
$userName = 'sinama'
$steps = New-Object Collections.ArrayList
$script:outputs = 0
$utf8 = New-Object Text.UTF8Encoding $false

if ($env:USERNAME -ne 'WDAGUtilityAccount') { throw 'This script runs only in Windows Sandbox' }

$desktop = [Environment]::GetFolderPath('Desktop')
$packages = @{
  1 = Join-Path $desktop 'paket 1 [ilk] & (kopya)'
  2 = Join-Path $desktop 'paket 2'
  3 = Join-Path $desktop 'paket 3'
}

function Assert-That([bool]$isTrue, [string]$text) {
  if (-not $isTrue) { throw $text }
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
  $script:outputs++
  $output = Join-Path $results "kurulum-$($script:outputs).txt"
  $command = "[Console]::OutputEncoding = New-Object Text.UTF8Encoding `$false; & '$($file.Replace("'", "''"))' -Quiet $arguments; exit `$LASTEXITCODE"
  $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes("`$ProgressPreference = 'SilentlyContinue'; $command"))
  $process = Start-Process powershell.exe -PassThru -WindowStyle Hidden -RedirectStandardOutput $output -RedirectStandardError "$output.hata" `
    -ArgumentList "-NoProfile -ExecutionPolicy Bypass -EncodedCommand $encoded"
  $process.Handle | Out-Null
  [pscustomobject]@{ Process = $process; Output = $output }
}

function Invoke-Script([string]$file, [string]$arguments) {
  $run = Start-Script $file $arguments
  if (-not $run.Process.WaitForExit(900000)) {
    $run.Process.Kill()
    throw "$file did not end"
  }
  [pscustomobject]@{ ExitCode = $run.Process.ExitCode; Text = [IO.File]::ReadAllText($run.Output) }
}

function Install-Package([int]$number, [int]$expected) {
  $result = Invoke-Script (Join-Path $packages[$number] 'program\install.ps1')
  Assert-That ($result.ExitCode -eq $expected) "install.ps1 of package $number ended with $($result.ExitCode)"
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

function Read-Shared([string]$file) {
  $stream = New-Object IO.FileStream $file, 'Open', 'Read', 'ReadWrite, Delete'
  try { (New-Object IO.StreamReader $stream).ReadToEnd() } finally { $stream.Dispose() }
}

function Get-Password([string]$file) {
  if ([IO.File]::ReadAllText($file) -notmatch '://\w+:([0-9a-f]{64})@') { throw "There is no password in $file" }
  $Matches[1]
}

function Invoke-Sql([string]$sql) {
  $file = Join-Path $probeFolder 'query.sql'
  [IO.File]::WriteAllText($file, $sql, $utf8)
  $env:PGPASSWORD = Get-Password $settingsFile
  try {
    $answer = & (Join-Path $program 'postgres\bin\psql.exe') -X -q -A -t -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 5440 -U vaxenping -d vaxenping -f $file
    if ($LASTEXITCODE -ne 0) { throw "psql ended with $LASTEXITCODE" }
    "$answer".Trim()
  } finally {
    Remove-Item Env:PGPASSWORD
  }
}

function Assert-UserIsThere {
  Assert-That ((Invoke-Sql "SELECT count(*) FROM `"User`" WHERE username = '$userName'") -eq '1') 'The user is gone'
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
  Register-ScheduledTask -TaskName $name -Action $action -Principal (New-ScheduledTaskPrincipal -UserId $account -LogonType ServiceAccount) | Out-Null
  try {
    Start-ScheduledTask -TaskName $name
    Wait-For 60 'The answer of the task' { (Test-Path -LiteralPath $answer) -and (Get-Item -LiteralPath $answer).Length -gt 0 } | Out-Null
    [IO.File]::ReadAllText($answer)
  } finally {
    Unregister-ScheduledTask -TaskName $name -Confirm:$false
  }
}

function Set-Setting([string]$name, [string]$value) {
  $text = [IO.File]::ReadAllText($settingsFile) -replace "(?m)^$name=[^\r\n]*", "$name=$value"
  [IO.File]::WriteAllText($settingsFile, $text, $utf8)
}

function Get-MachineState {
  $rules = Get-NetFirewallRule | ForEach-Object { "$($_.Name)|$($_.Enabled)|$($_.Direction)|$($_.Action)" } | Sort-Object
  [pscustomobject]@{ Rules = @($rules); Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') }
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

try {
  foreach ($number in 1, 2, 3) {
    Copy-Item -LiteralPath (Join-Path $source "paket$number") -Destination $packages[$number] -Recurse
  }
  New-Item -ItemType Directory $probeFolder | Out-Null
  & "$env:SystemRoot\System32\icacls.exe" $probeFolder /grant '*S-1-1-0:(OI)(CI)M' /Q | Out-Null
  $before = Get-MachineState
  $installer = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  $system = 'S-1-5-18'
  $administrators = 'S-1-5-32-544'
  $network = 'S-1-5-20'

  Invoke-Step '1 First install' {
    Assert-That (-not (Test-Path -LiteralPath "$env:SystemRoot\System32\vcruntime140.dll")) 'This machine has its own VC++ runtime, so nothing is proven'
    Install-Package 1 0 | Out-Null
    Assert-That (Test-Health) 'Not healthy'
    foreach ($port in 4100, 5440) {
      $addresses = @(Get-NetTCPConnection -State Listen -LocalPort $port | ForEach-Object { $_.LocalAddress } | Sort-Object -Unique) -join ' '
      Assert-That ($addresses -eq '127.0.0.1') "Port $port listens on $addresses"
    }
    Get-InstalledVersion
  }

  Invoke-Step '2 Accounts and rights' {
    "$(& "$env:SystemRoot\System32\sc.exe" showsid VaxenPingDB)" -match 'S-1-5-80-[\d-]+' | Out-Null
    $service = $Matches[0]
    $accounts = Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -like "$program\*" } | ForEach-Object {
      "$($_.Name) $((Invoke-CimMethod $_ -MethodName GetOwnerSid).Sid)"
    } | Sort-Object -Unique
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
  }

  Invoke-Step '3 No secrets' {
    $secrets = (Get-Password $settingsFile), (Get-Password $adminFile)
    $texts = @{}
    foreach ($file in @(Get-ChildItem -LiteralPath (Join-Path $root 'log'), (Join-Path $data 'postgres\log'), $results -File -Recurse)) {
      $texts[$file.FullName] = Read-Shared $file.FullName
    }
    foreach ($name in $taskNames) { $texts[$name] = Export-ScheduledTask -TaskName $name }
    $texts['service'] = (Get-CimInstance Win32_Service -Filter "Name='VaxenPingDB'").PathName
    foreach ($name in $texts.Keys) {
      foreach ($secret in $secrets) { Assert-That (-not "$($texts[$name])".Contains($secret)) "A password is in $name" }
    }
    "$($texts.Count) texts"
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
    Stop-Process -Id $app -Force
    Wait-For 30 'A new app' { $now = Get-AppId; $now -and $now -ne $app -and (Test-Health) }
    $supervisor = (Get-Node 'supervise.mjs').ProcessId
    Stop-Process -Id $supervisor -Force
    Wait-For 360 'A new supervisor' { $now = Get-Node 'supervise.mjs'; $now -and $now.ProcessId -ne $supervisor -and (Test-Health) }
  }

  Invoke-Step '7 The database ends' {
    $app = Get-AppId
    $database = [int](Read-Shared (Join-Path $data 'postgres\postmaster.pid')).Split("`n")[0].Trim()
    Assert-That ((Get-Process -Id $database).Name -eq 'postgres') 'This is not the database'
    Stop-Process -Id $database -Force
    Wait-For 360 'A new database' {
      $now = Get-NetTCPConnection -State Listen -LocalPort 5440 -ErrorAction SilentlyContinue | Select-Object -First 1
      $now -and $now.OwningProcess -ne $database -and (Get-Service VaxenPingDB).Status -eq 'Running' -and (Test-Health)
    }
    Assert-That ((Get-AppId) -eq $app) 'The app was restarted'
  }

  Invoke-Step '8 Nightly backup' {
    Start-ScheduledTask -TaskName 'VaxenPing Yedek'
    Wait-For 120 'The backup' { @(Get-ChildItem -LiteralPath $backups -Filter 'gece-*.dump').Count -gt 0 }
    Wait-For 30 'The line in yedek.log' {
      $file = Join-Path $root 'log\yedek.log'
      (Test-Path -LiteralPath $file) -and (Read-Shared $file).Trim()
    }
  }

  Invoke-Step '9 Update' {
    Install-Package 2 0 | Out-Null
    Assert-That ((Get-InstalledVersion) -eq (Get-PackageVersion 2)) 'The version is not the new one'
    Assert-That ((Invoke-Sql "SELECT to_regclass('`"SandboxProbe`"') IS NOT NULL") -eq 't') 'The migration is missing'
    Assert-UserIsThere
    Assert-That (@(Get-ChildItem -LiteralPath $backups -Filter 'guncelleme-*.dump').Count -gt 0) 'There is no backup'
  }

  Invoke-Step '10 An older package' {
    $app = Get-AppId
    Install-Package 1 1 | Out-Null
    Assert-That ((Get-AppId) -eq $app) 'The app was restarted'
    Assert-That ((Get-InstalledVersion) -eq (Get-PackageVersion 2)) 'The version has changed'
    Assert-That (Test-Health) 'Not healthy'
  }

  Invoke-Step '11 A bad update' {
    Install-Package 3 1 | Out-Null
    Assert-That ((Get-InstalledVersion) -eq (Get-PackageVersion 2)) 'The old version is not back'
    Assert-That (Test-Health) 'Not healthy'
    Assert-UserIsThere
  }

  Invoke-Step '12 A cut-off update' {
    $mark = Join-Path $root 'program-eski\goc-basladi.txt'
    $run = Start-Script (Join-Path $packages[3] 'program\install.ps1')
    while (-not (Test-Path -LiteralPath $mark)) {
      if ($run.Process.HasExited) { throw 'The update ended before it could be cut off' }
      Start-Sleep -Milliseconds 20
    }
    $run.Process.Kill()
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
    Assert-That ((Invoke-Script $script).ExitCode -eq 1) 'The wrong address was accepted'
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

  Copy-Item -LiteralPath (Join-Path $root 'log') -Destination (Join-Path $results 'log') -Recurse
  New-Item -ItemType Directory (Join-Path $results 'postgres-log') | Out-Null
  foreach ($file in Get-ChildItem -LiteralPath (Join-Path $data 'postgres\log') -File) {
    [IO.File]::WriteAllText((Join-Path $results "postgres-log\$($file.Name)"), (Read-Shared $file.FullName), $utf8)
  }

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
} catch {
  $steps.Add([ordered]@{ name = 'The scenario itself'; ok = $false; seconds = 0; detail = "$_" }) | Out-Null
} finally {
  Save-Result $true
  Stop-Computer -Force
}
