$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$root = 'C:\VaxenPing'
$program = Join-Path $root 'program'
$previous = Join-Path $root 'program-eski'
$next = Join-Path $root 'program-yeni'
$data = Join-Path $root 'veri'
$logs = Join-Path $root 'log'
$backups = Join-Path $data 'yedek'
$databaseData = Join-Path $data 'postgres'
$settingsFile = Join-Path $data 'ayarlar.env'
$adminFile = Join-Path $data 'yonetici.env'
$passwordFile = Join-Path $data 'parola.tmp'
$healthyMark = Join-Path $program 'saglam.txt'
$noteName = 'kayit-yedegi.txt'
$startedName = 'goc-basladi.txt'
$serverTask = 'VaxenPing Sunucu'
$backupTask = 'VaxenPing Yedek'
$databaseTask = 'VaxenPing Veritabani'
$databaseService = 'VaxenPingDB'
$commandNames = 'Durum.cmd', 'Ayarlar.cmd', 'Yonetici.cmd', 'Kaldir.cmd'

function Test-Administrator {
  $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
  ([Security.Principal.WindowsPrincipal]$identity).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Start-AsAdministrator([string]$script) {
  try {
    Start-Process powershell.exe -Verb RunAs -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$script`""
  } catch {
    Write-Host 'Yönetici izni verilmedi. Hiçbir şey değiştirilmedi.' -ForegroundColor Yellow
    Read-Host 'Kapatmak için Enter tuşuna bas' | Out-Null
  }
}

function Enter-Setup {
  $lock = New-Object Threading.Mutex $false, 'Global\VaxenPingKurulum'
  try { $isLocked = $lock.WaitOne(0) } catch [Threading.AbandonedMutexException] { $isLocked = $true }
  if (-not $isLocked) { throw 'VaxenPing ile ilgili bir işlem zaten başka bir pencerede çalışıyor. Hiçbir şey değiştirilmedi. O pencerenin bitmesini bekle ve yeniden dene.' }
  $lock
}

function Write-Failure($failure, [string]$state) {
  if ($failure.TargetObject -is [string] -and $failure.TargetObject -ceq "$failure") {
    Write-Host "$failure" -ForegroundColor Yellow
  } else {
    Write-Host "Beklenmeyen bir hata oldu. $state Bu pencerenin ekran görüntüsünü gönder." -ForegroundColor Yellow
    Write-Host "Teknik bilgi: $failure"
  }
}

function Read-Settings([string]$folder) {
  Get-Content -LiteralPath (Join-Path $folder 'settings.json') -Raw -Encoding UTF8 | ConvertFrom-Json
}

function Save-File([string]$path, [string]$text) {
  $copy = "$path.yeni"
  [IO.File]::WriteAllText($copy, $text, (New-Object Text.UTF8Encoding $false))
  if (Test-Path -LiteralPath $path) {
    [IO.File]::Replace($copy, $path, [NullString]::Value)
  } else {
    [IO.File]::Move($copy, $path)
  }
}

function Remove-Folder([string]$path) {
  if (Test-Path -LiteralPath $path) { [IO.Directory]::Delete($path, $true) }
}

function Remove-File([string]$path) {
  if (Test-Path -LiteralPath $path) { [IO.File]::Delete($path) }
}

function Assert-NoLink([string]$path) {
  if (-not (Test-Path -LiteralPath $path)) { return }
  if ((Get-Item -LiteralPath $path -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {
    throw "$path başka bir yere yönlendiriyor. İşlem güvenlik için durdu, hiçbir şey değiştirilmedi. Bu pencerenin ekran görüntüsünü gönder."
  }
}

function Test-TrustedOwner([string]$path) {
  (Get-Acl -LiteralPath $path).GetOwner([Security.Principal.SecurityIdentifier]).Value -in 'S-1-5-32-544', 'S-1-5-18'
}

function Assert-OurFolder {
  foreach ($path in $root, $program, $previous, $next, $data, $databaseData, $backups, $logs) { Assert-NoLink $path }
  foreach ($path in $root, $program, $previous, $next) {
    if ((Test-Path -LiteralPath $path) -and -not (Test-TrustedOwner $path)) {
      throw "$path klasörü zaten var ama onu bu kurulum açmamış. Güvenlik için işlem durdu, hiçbir şey değiştirilmedi. Bu pencerenin ekran görüntüsünü gönder."
    }
  }
}

function Invoke-Icacls {
  & "$env:SystemRoot\System32\icacls.exe" @args /Q | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Klasör izinleri ayarlanamadı: $($args[0])" }
}

function Set-SettingsAccess {
  foreach ($file in $settingsFile, $adminFile) {
    if (-not (Test-Path -LiteralPath $file)) { continue }
    Assert-NoLink $file
    Invoke-Icacls $file /setowner '*S-1-5-32-544'
    Invoke-Icacls $file /reset
  }
  if (Test-Path -LiteralPath $settingsFile) { Invoke-Icacls $settingsFile /grant:r '*S-1-5-20:R' }
}

function Assert-Finished {
  if (-not (Test-Path -LiteralPath $program) -and -not (Test-Path -LiteralPath $previous)) {
    throw 'VaxenPing bu bilgisayarda kurulu değil. Önce sana verilen klasördeki Kur.cmd dosyasına çift tıkla.'
  }
  if (-not (Test-Path -LiteralPath $healthyMark)) {
    throw 'Kurulum veya güncelleme yarım kalmış. Önce sana verilen klasördeki Kur.cmd dosyasına çift tıkla, bitince burayı yeniden aç.'
  }
}

function Get-ProcessBelow([string]$folder) {
  Get-Process -ErrorAction SilentlyContinue |
    Where-Object { "$($_.Path)".Replace('/', '\').StartsWith("$folder\", [StringComparison]::OrdinalIgnoreCase) }
}

function Get-OwnProcess {
  Get-ProcessBelow $program | Where-Object { $_.Name -in 'node', 'pg_dump', 'pg_restore' }
}

function Get-DatabaseProcess {
  Get-ProcessBelow (Join-Path $program 'postgres\bin') | Where-Object { $_.Name -notin 'pg_dump', 'pg_restore' }
}

function Get-OldestFirst($processes) {
  $processes | Sort-Object {
    $start = try { $_.StartTime } catch { $null }
    if ($start) { $start } else { [datetime]::MaxValue }
  }
}

function Stop-NextProgram {
  $end = (Get-Date).AddSeconds(15)
  while ($processes = @(Get-ProcessBelow $next)) {
    if ((Get-Date) -gt $end) { throw 'Yarım kalmış bir kurulumun programı durdurulamadı. Bilgisayarı yeniden başlat ve yeniden dene.' }
    $processes | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 300
  }
}

function Get-Listener([int]$port) {
  Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
    Where-Object { $_.LocalPort -eq $port }
}

function Read-Url([string]$url, [switch]$Direct) {
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $request = [Net.HttpWebRequest]::Create($url)
  $request.Timeout = 10000
  $request.AllowAutoRedirect = $false
  if ($Direct) { $request.Proxy = $null }
  $response = $request.GetResponse()
  try {
    $reader = New-Object IO.StreamReader $response.GetResponseStream()
    [pscustomobject]@{ Status = [int]$response.StatusCode; Text = $reader.ReadToEnd() }
  } finally {
    $response.Close()
  }
}

function Read-LocalHealth([int]$port) {
  try {
    $health = (Read-Url "http://127.0.0.1:$port/api/health" -Direct).Text | ConvertFrom-Json
    if ($health.status -eq 'ok') { $health }
  } catch { $null }
}

function Test-OnlyLocal([int]$port) {
  $own = @(Get-OwnProcess | ForEach-Object { $_.Id })
  $listeners = @(Get-Listener $port)
  $foreign = @($listeners | Where-Object { $_.LocalAddress -ne '127.0.0.1' -or $own -notcontains $_.OwningProcess })
  $listeners.Count -gt 0 -and $foreign.Count -eq 0
}

function Wait-Healthy($settings, [int]$seconds = 60) {
  $end = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $end) {
    if ((Read-LocalHealth $settings.port) -and (Test-OnlyLocal $settings.port)) { return $true }
    Start-Sleep -Seconds 1
  }
  return $false
}

function ConvertTo-Argument([string]$text) {
  '"' + (($text -replace '(\\*)"', '$1$1\"') -replace '(\\+)$', '$1$1') + '"'
}

function Invoke-Program([string]$file, [string[]]$arguments) {
  Get-ChildItem Env: |
    Where-Object { $_.Name -match '^(PG.*|DATABASE_URL|DATABASE_ADMIN_URL|NODE_OPTIONS|SMTP_URL|MAIL_FROM|BLOCKED_TARGET_IPS|ALLOWED_OWN_HOSTS|NUXT_PUBLIC_REGISTRATION_ENABLED)$' } |
    ForEach-Object { [Environment]::SetEnvironmentVariable($_.Name, $null) }
  $start = New-Object Diagnostics.ProcessStartInfo $file
  $start.Arguments = @($arguments | ForEach-Object { ConvertTo-Argument $_ }) -join ' '
  $start.WorkingDirectory = Split-Path $file
  $start.UseShellExecute = $false
  $start.CreateNoWindow = $true
  $start.RedirectStandardOutput = $true
  $start.RedirectStandardError = $true
  $start.StandardOutputEncoding = [Text.Encoding]::UTF8
  $start.StandardErrorEncoding = [Text.Encoding]::UTF8
  $process = [Diagnostics.Process]::Start($start)
  try {
    $output = $process.StandardOutput.ReadToEndAsync()
    $failure = $process.StandardError.ReadToEndAsync()
    $process.WaitForExit()
    [pscustomobject]@{ ExitCode = $process.ExitCode; Output = $output.Result; Error = $failure.Result.Trim() }
  } finally {
    $process.Dispose()
  }
}

function Invoke-Tool([string]$folder, [string]$name, [string[]]$arguments = @(), [switch]$Admin) {
  $files = @("--env-file=$settingsFile")
  if ($Admin) { $files += "--env-file=$adminFile" }
  $result = Invoke-Program (Join-Path $folder 'node.exe') ($files + (Join-Path $folder "app\server\tools\$name") + $arguments)
  if ($result.ExitCode -ne 0) {
    $reason = if ($result.Error) { $result.Error } else { "$name ended with code $($result.ExitCode)" }
    throw (New-Object InvalidOperationException $reason)
  }
  $result.Output -split '\r?\n' | Where-Object { $_ }
}

function Get-NightlyArgument {
  $arguments = @("--env-file=$settingsFile", "$program\app\server\tools\backup.mjs", 'gece', $backups, "$program\postgres\bin", "$logs\yedek.log")
  @($arguments | ForEach-Object { ConvertTo-Argument $_ }) -join ' '
}

function Test-Task([string]$name) {
  try { $null -ne (Get-ScheduledTask -TaskName $name -ErrorAction Stop) } catch {
    if ($_.CategoryInfo.Category -ne 'ObjectNotFound') { throw }
    $false
  }
}

function Update-Task([string]$name, [scriptblock]$work) {
  if (-not (Test-Task $name)) { return }
  try { & $work } catch {
    $failure = $_
    $isThere = try { Test-Task $name } catch { $true }
    if ($isThere) { throw $failure }
  }
}

function Register-Tasks([switch]$OnlyAtStartup, [switch]$ByHand) {
  $account = New-ScheduledTaskPrincipal -UserId 'S-1-5-20' -LogonType ServiceAccount -RunLevel Limited
  $midnight = (Get-Date).Date
  $often = New-ScheduledTaskTrigger -Once -At $midnight -RepetitionInterval (New-TimeSpan -Minutes 5)
  $isComplete = -not $OnlyAtStartup -and -not $ByHand

  $triggers = @{}
  if ($OnlyAtStartup) { $triggers.Trigger = New-ScheduledTaskTrigger -AtStartup }
  if ($isComplete) { $triggers.Trigger = @((New-ScheduledTaskTrigger -AtStartup), $often) }
  $serverAction = New-ScheduledTaskAction -Execute (Join-Path $program 'node.exe') -Argument "`"$program\supervise.mjs`"" -WorkingDirectory $program
  $serverSettings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) `
    -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -Priority 5
  Register-ScheduledTask -TaskName $serverTask -Principal $account -Action $serverAction @triggers `
    -Settings $serverSettings -Description 'VaxenPing sunucusunu çalışır tutar.' -Force | Out-Null

  if (-not $isComplete) {
    foreach ($name in $backupTask, $databaseTask) {
      Update-Task $name {
        Stop-ScheduledTask -TaskName $name
        Unregister-ScheduledTask -TaskName $name -Confirm:$false
      }
    }
    return
  }

  $backupAction = New-ScheduledTaskAction -Execute (Join-Path $program 'node.exe') -Argument (Get-NightlyArgument) -WorkingDirectory $program
  $backupSettings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 30) `
    -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
  Register-ScheduledTask -TaskName $backupTask -Principal $account -Action $backupAction `
    -Trigger (New-ScheduledTaskTrigger -Daily -At $midnight.AddHours(4.25)) `
    -Settings $backupSettings -Description 'VaxenPing kayıtlarını her gece yedekler.' -Force | Out-Null

  $system = New-ScheduledTaskPrincipal -UserId 'S-1-5-18' -LogonType ServiceAccount -RunLevel Highest
  $databaseAction = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\sc.exe" -Argument "start $databaseService"
  $databaseSettings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 1) `
    -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
  Register-ScheduledTask -TaskName $databaseTask -Principal $system -Action $databaseAction -Trigger $often `
    -Settings $databaseSettings -Description 'VaxenPing veritabanı durduysa yeniden başlatır.' -Force | Out-Null
}

function Stop-Tasks {
  foreach ($name in $serverTask, $backupTask, $databaseTask) {
    Update-Task $name { Stop-ScheduledTask -TaskName $name }
  }
  $end = (Get-Date).AddSeconds(15)
  while (Get-OwnProcess) {
    if ((Get-Date) -gt $end) { Get-OwnProcess | Stop-Process -Force -ErrorAction SilentlyContinue }
    if ((Get-Date) -gt $end.AddSeconds(15)) { throw 'Çalışan VaxenPing sunucusu durdurulamadı. Bilgisayarı yeniden başlat ve yeniden dene.' }
    Start-Sleep -Milliseconds 300
  }
}

function Remove-Tasks {
  foreach ($name in $serverTask, $backupTask, $databaseTask) {
    Update-Task $name { Disable-ScheduledTask -TaskName $name | Out-Null }
  }
  Stop-Tasks
  foreach ($name in $serverTask, $backupTask, $databaseTask) {
    Update-Task $name { Unregister-ScheduledTask -TaskName $name -Confirm:$false }
  }
}

function Get-DatabaseService {
  Get-CimInstance Win32_Service -Filter "Name='$databaseService'"
}

function Find-DatabaseService {
  try { Get-Service -Name $databaseService -ErrorAction Stop } catch { if (Get-DatabaseService) { throw } }
}

function Test-DatabaseService {
  $service = Get-DatabaseService
  if (-not $service) { return $false }
  $path = "$($service.PathName)".Replace('/', '\')
  $path.IndexOf("`"$program\postgres\", [StringComparison]::OrdinalIgnoreCase) -eq 0 -and
    $path.IndexOf("`"$databaseData`"", [StringComparison]::OrdinalIgnoreCase) -gt 0
}

function Start-Database {
  if (-not (Test-DatabaseService)) { throw 'Veritabanı hizmeti yok veya VaxenPing''e ait değil. Kur.cmd dosyasına yeniden çift tıkla.' }
  $service = Get-Service -Name $databaseService
  if ($service.Status -eq 'StopPending') { $service.WaitForStatus('Stopped', [TimeSpan]::FromSeconds(60)) }
  Start-Service -Name $databaseService
  $service.WaitForStatus('Running', [TimeSpan]::FromSeconds(60))
}

function Stop-Database {
  $service = if (Test-DatabaseService) { Find-DatabaseService }
  if ($service -and $service.Status -eq 'Running') {
    try { $service.Stop() } catch {
      $failure = $_
      $status = try { (Find-DatabaseService).Status } catch { 'Running' }
      if ($status -eq 'Running') { throw $failure }
    }
  }
  $end = (Get-Date).AddSeconds(60)
  while ($processes = @(Get-DatabaseProcess)) {
    $now = Get-Date
    if ($now -gt $end.AddSeconds(30)) { throw 'Veritabanı durdurulamadı. Bilgisayarı yeniden başlat ve yeniden dene.' }
    if ($now -gt $end) {
      Get-OldestFirst $processes | Where-Object { $_.Name -ne 'pg_ctl' -or $now -gt $end.AddSeconds(15) } |
        Stop-Process -Force -ErrorAction SilentlyContinue
    }
    Start-Sleep -Milliseconds 300
  }
  if ($service) { $service.WaitForStatus('Stopped', [TimeSpan]::FromSeconds(30)) }
}

function Remove-Database {
  $isOurs = Test-DatabaseService
  Stop-Database
  if (-not $isOurs) { return }
  Invoke-Program "$env:SystemRoot\System32\sc.exe" @('delete', $databaseService) | Out-Null
  $end = (Get-Date).AddSeconds(30)
  while (Get-DatabaseService) {
    if ((Get-Date) -gt $end) { throw 'Veritabanı hizmeti silinemedi. Hizmetler penceresi açıksa kapat, bilgisayarı yeniden başlat ve yeniden dene.' }
    Start-Sleep -Milliseconds 300
  }
}
