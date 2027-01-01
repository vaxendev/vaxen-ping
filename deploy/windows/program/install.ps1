param([switch]$Quiet)
. (Join-Path $PSScriptRoot 'common.ps1')

$source = Split-Path $PSScriptRoot

function Test-Package([string]$folder) {
  $list = Join-Path $folder 'program\dosyalar.txt'
  if (-not (Test-Path -LiteralPath $list)) { return $false }
  foreach ($line in [IO.File]::ReadAllLines($list)) {
    $size, $name = $line -split ' ', 2
    $file = [IO.FileInfo](Join-Path $folder $name)
    if (-not $file.Exists -or $file.Length -ne $size) { return $false }
  }
  return $true
}

function Get-FreeSpace {
  (New-Object IO.DriveInfo $root).AvailableFreeSpace
}

function Assert-PortIsFree([int]$port, $ownProcesses) {
  $own = @($ownProcesses | ForEach-Object { $_.Id })
  $foreign = @(Get-Listener $port | Where-Object { $own -notcontains $_.OwningProcess })
  if ($foreign.Count -eq 0) { return }
  $names = ($foreign | ForEach-Object { (Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue).Name } | Sort-Object -Unique) -join ', '
  throw "$port numaralı bağlantı noktasını başka bir program kullanıyor ($names). Hiçbir şey değiştirilmedi. Bu pencerenin ekran görüntüsünü gönder."
}

function Assert-Source {
  if ("$source\".StartsWith("$root\", [StringComparison]::OrdinalIgnoreCase)) {
    throw "Kur.cmd dosyasını $root içinden değil, sana verilen klasörden aç. Hiçbir şey değiştirilmedi."
  }
  if (-not (Test-Package $source)) {
    throw 'Bu klasörde eksik dosya var. Hiçbir şey değiştirilmedi. Klasörün tamamını yeniden kopyala, kopyalama bitince Kur.cmd dosyasına yeniden çift tıkla.'
  }
}

function Assert-Ready($settings) {
  if (-not [Environment]::Is64BitOperatingSystem) {
    throw 'VaxenPing yalnızca 64 bit Windows üzerinde çalışır. Hiçbir şey değiştirilmedi. Başka bir bilgisayar kullan.'
  }
  if ((Get-FreeSpace) -lt 3GB) {
    throw 'Diskte en az 3 GB boş yer gerekiyor. Hiçbir şey değiştirilmedi. Yer aç ve Kur.cmd dosyasına yeniden çift tıkla.'
  }
  Assert-PortIsFree $settings.port (Get-OwnProcess)
  Assert-PortIsFree $settings.databasePort (Get-DatabaseProcess)
  if ((Get-DatabaseService) -and -not (Test-DatabaseService)) {
    throw "Bu bilgisayarda $databaseService adında başka bir hizmet var. Hiçbir şey değiştirilmedi. Bu pencerenin ekran görüntüsünü gönder."
  }
  if (Test-Path -LiteralPath $databaseData) {
    $versionFile = Join-Path $databaseData 'PG_VERSION'
    $installed = if (Test-Path -LiteralPath $versionFile) { [IO.File]::ReadAllText($versionFile).Trim() } else { '?' }
    if ($installed -ne $settings.postgresVersion.Split('.')[0]) {
      throw "Kayıtlar PostgreSQL $installed ile oluşturulmuş, bu paket ise $($settings.postgresVersion) getiriyor. Hiçbir şey değiştirilmedi, kayıtlar duruyor. Bu pencerenin ekran görüntüsünü gönder."
    }
    if (-not (Test-Path -LiteralPath $adminFile)) {
      throw "$adminFile dosyası yok, kayıtlar onsuz açılamaz. Hiçbir şey değiştirilmedi. Dosyayı geri koy veya bu pencerenin ekran görüntüsünü gönder."
    }
  }
}

function New-RealFolder([string]$path) {
  New-Item -ItemType Directory -Force -Path $path | Out-Null
  Assert-NoLink $path
}

function Assert-NoLinkBelow([string]$path) {
  Assert-NoLink $path
  Get-ChildItem -LiteralPath $path -Recurse -Force |
    Where-Object { $_.Attributes -band [IO.FileAttributes]::ReparsePoint } |
    ForEach-Object { Assert-NoLink $_.FullName }
}

function Get-ServiceSid {
  $answer = Invoke-Program "$env:SystemRoot\System32\sc.exe" @('showsid', $databaseService)
  if ($answer.Output -notmatch 'S-1-5-80-[\d-]+') { throw 'The SID of the database service could not be read' }
  $Matches[0]
}

function Grant-ServiceAccess([string]$folder, [Security.AccessControl.FileSystemRights]$rights) {
  $sid = New-Object Security.Principal.SecurityIdentifier (Get-ServiceSid)
  $access = [IO.Directory]::GetAccessControl($folder, 'Access')
  $access.SetAccessRule((New-Object Security.AccessControl.FileSystemAccessRule $sid, $rights, 'ContainerInherit, ObjectInherit', 'None', 'Allow'))
  [IO.Directory]::SetAccessControl($folder, $access)
}

function Initialize-Folders {
  foreach ($folder in $root, $data, $backups, $logs) { New-RealFolder $folder }
  foreach ($folder in $backups, $logs) { Assert-NoLinkBelow $folder }
  foreach ($folder in $root, $data, $backups, $logs) { Invoke-Icacls $folder /setowner '*S-1-5-32-544' }
  Invoke-Icacls $root /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-20:(OI)(CI)RX' '*S-1-5-32-545:(OI)(NP)RX'
  Invoke-Icacls $data /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F'
  foreach ($folder in $backups, $logs) { Invoke-Icacls $folder /grant:r '*S-1-5-20:(OI)(CI)M' }
}

function Protect-Program([string]$folder) {
  Assert-NoLinkBelow $folder
  Invoke-Icacls $folder /setowner '*S-1-5-32-544' /T
  Invoke-Icacls $folder /reset /T
  Grant-ServiceAccess (Join-Path $folder 'postgres') 'ReadAndExecute'
}

function New-Secret {
  $bytes = New-Object byte[] 32
  $random = [Security.Cryptography.RandomNumberGenerator]::Create()
  try { $random.GetBytes($bytes) } finally { $random.Dispose() }
  [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
}

function Initialize-Settings($settings) {
  $isThere = Test-Path -LiteralPath $settingsFile
  $current = if ($isThere) { [IO.File]::ReadAllText($settingsFile) } else { '' }
  if ($current -notmatch '(?m)^\s*DATABASE_URL\s*=[ \t]*["'']?[^\s"'']') {
    $address = "DATABASE_URL=postgresql://vaxenping:$(New-Secret)@127.0.0.1:$($settings.databasePort)/vaxenping"
    $top = @(
      '# VaxenPing ayarlari. Degistirmek icin Ayarlar.cmd dosyasini kullan.'
      '# Veritabani adresi. Bunu degistirme.'
      $address
    )
    $rest = if ($isThere) {
      $current -split '\r?\n' | Where-Object { $_ -notmatch '^\s*DATABASE_URL\s*=' }
    } else {
      '# Posta sunucusu, ornek smtp://KULLANICI:PAROLA@mail.example.com:587'
      'SMTP_URL='
      '# Gonderen, ornek VaxenPing <bildirim@example.com>'
      'MAIL_FROM='
      '# Sunucunun dis IP adresi, ornek 203.0.113.10'
      'BLOCKED_TARGET_IPS='
      '# Bu sunucuda calisan ve izlenecek kendi siteleri, ornek example.com,www.example.com'
      'ALLOWED_OWN_HOSTS='
      '# Herkes kayit olabilsin mi: true veya false'
      'NUXT_PUBLIC_REGISTRATION_ENABLED=true'
      '# Degerin icinde diyez isareti varsa degeri cift tirnak icine al.'
      ''
    }
    Save-File $settingsFile (($top + $rest) -join "`r`n")
  }
  Set-SettingsAccess
}

function Initialize-Database($settings) {
  if (Test-Path -LiteralPath $databaseData) { return }
  $folder = "$databaseData-yeni"
  $postgres = Join-Path $program 'postgres'
  $user = "*$([Security.Principal.WindowsIdentity]::GetCurrent().User.Value)"
  $password = New-Secret
  Remove-Folder $folder
  Save-File $adminFile "# VaxenPing veritabani yoneticisi. Bu dosyayi degistirme.`r`nDATABASE_ADMIN_URL=postgresql://postgres:$password@127.0.0.1:$($settings.databasePort)/postgres`r`n"
  Set-SettingsAccess
  New-RealFolder $folder
  try {
    Invoke-Icacls $folder /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' "${user}:(OI)(CI)F"
    Grant-ServiceAccess $folder 'Modify'
    Invoke-Icacls $postgres /grant "${user}:(OI)(CI)RX"
    Remove-File $passwordFile
    [IO.File]::WriteAllText($passwordFile, '')
    Invoke-Icacls $passwordFile /grant "${user}:R"
    [IO.File]::WriteAllText($passwordFile, $password, (New-Object Text.UTF8Encoding $false))
    $result = Invoke-Program (Join-Path $postgres 'bin\initdb.exe') @(
      '-D', $folder, '-U', 'postgres', "--pwfile=$passwordFile", '--auth-local=scram-sha-256', '--auth-host=scram-sha-256',
      '--encoding=UTF8', '--locale=C', '--locale-provider=builtin', '--builtin-locale=C.UTF-8'
    )
    if ($result.ExitCode -ne 0) { throw (New-Object InvalidOperationException "initdb: $($result.Error)") }
  } finally {
    Remove-File $passwordFile
    try { Invoke-Icacls $postgres /remove:g $user } finally { Invoke-Icacls $folder /remove:g $user }
  }
  Invoke-Icacls $folder /setowner '*S-1-5-32-544' /T
  Move-Folder $folder $databaseData
}

function Write-DatabaseConfig($settings) {
  Save-File (Join-Path $databaseData 'vaxenping.conf') (@(
    "listen_addresses = '127.0.0.1'"
    "port = $($settings.databasePort)"
    "password_encryption = 'scram-sha-256'"
    "shared_buffers = '128MB'"
    'max_connections = 40'
    'logging_collector = on'
    "log_directory = 'log'"
    "log_filename = 'postgresql-%a.log'"
    "log_rotation_age = '1d'"
    'log_rotation_size = 0'
    'log_truncate_on_rotation = on'
    ''
  ) -join "`n")
  $file = Join-Path $databaseData 'postgresql.conf'
  $lines = @([IO.File]::ReadAllLines($file) | Where-Object { $_ -notmatch "^\s*include\s*=?\s*'vaxenping\.conf'" })
  Save-File $file (($lines + "include 'vaxenping.conf'" + '') -join "`n")
}

function Register-Database {
  if (-not (Get-DatabaseService)) {
    $result = Invoke-Program (Join-Path $program 'postgres\bin\pg_ctl.exe') @(
      'register', '-N', $databaseService, '-U', "NT SERVICE\$databaseService", '-D', $databaseData, '-S', 'auto', '-W'
    )
    if ($result.ExitCode -ne 0) { throw (New-Object InvalidOperationException "pg_ctl register: $($result.Error)") }
  }
  $sc = "$env:SystemRoot\System32\sc.exe"
  foreach ($arguments in @('failure', $databaseService, 'reset=', '86400', 'actions=', 'restart/5000/restart/30000/restart/60000'),
    @('failureflag', $databaseService, '1')) {
    $result = Invoke-Program $sc $arguments
    if ($result.ExitCode -ne 0) { throw (New-Object InvalidOperationException "sc $($arguments[0]): $($result.ExitCode)") }
  }
}

function Open-Database {
  Register-Database
  Start-Database
}

function Get-PendingCount([string]$folder) {
  $answer = "$(Invoke-Tool $folder 'migrate.mjs' @((Join-Path $folder 'migrations'), '--pending'))"
  if ($answer -notmatch '^\d+$') { throw (New-Object InvalidOperationException 'migrate.mjs gave no number') }
  [int]$answer
}

function Move-Folder([string]$from, [string]$to) {
  for ($try = 1; ; $try++) {
    try { [IO.Directory]::Move($from, $to); return }
    catch { if ($try -eq 10) { throw } }
    Start-Sleep -Seconds 1
  }
}

function Backup-Database([string]$folder) {
  $file = Invoke-Tool $folder 'backup.mjs' @('guncelleme', $backups, (Join-Path $folder 'postgres\bin')) | Select-Object -Last 1
  if (-not $file -or -not (Test-Path -LiteralPath $file)) { throw 'Kayıtların yedeği alınamadı.' }
  $file
}

function Update-Database([switch]$IsUpdate, [switch]$HadData) {
  Invoke-Tool $program 'setup.mjs' -Admin | Out-Null
  $pending = Get-PendingCount $program
  if ($pending -eq 0) { return }
  if ($IsUpdate) {
    Save-File (Join-Path $previous $startedName) "$pending"
  } elseif ($HadData) {
    Backup-Database $program | Out-Null
  }
  Invoke-Tool $program 'migrate.mjs' @(Join-Path $program 'migrations') | Out-Null
}

function Restore-Database {
  $started = Join-Path $previous $startedName
  if (-not (Test-Path -LiteralPath $started)) { return }
  Open-Database
  $pending = try { Get-PendingCount $program } catch { -1 }
  if ("$pending" -ne [IO.File]::ReadAllText($started).Trim()) {
    $backup = [IO.File]::ReadAllText((Join-Path $previous $noteName)).Trim()
    Invoke-Tool $program 'restore.mjs' @($backup, (Join-Path $program 'postgres\bin')) -Admin | Out-Null
  }
  Remove-File $started
}

function Suspend-Server([switch]$ByHand) {
  Register-Tasks -OnlyAtStartup:(-not $ByHand) -ByHand:$ByHand
  Stop-Tasks
}

function Start-Server {
  Start-ScheduledTask -TaskName $serverTask
}

function Save-HealthyMark {
  Save-File $healthyMark $source
}

function Complete-Installation {
  Remove-File (Join-Path $previous $startedName)
  Register-Tasks
}

function Test-Unfinished {
  (Test-Path -LiteralPath (Join-Path $previous 'saglam.txt')) -and -not (Test-Path -LiteralPath $healthyMark)
}

function Restore-OldVersion {
  Write-Host 'Eski sürüme dönülüyor...'
  try {
    if (Test-Unfinished) {
      Suspend-Server -ByHand
      Restore-Database
      Stop-Database
      if (Test-Path -LiteralPath $program) {
        Stop-NextProgram
        Remove-Folder $next
        Move-Folder $program $next
      }
      Move-Folder $previous $program
    }
    Open-Database
    Register-Tasks
    Start-Server
  } catch {
    $latest = Get-ChildItem -LiteralPath $backups -Filter 'guncelleme-*.dump' -ErrorAction SilentlyContinue |
      Sort-Object Name | Select-Object -Last 1
    $kept = if ($latest) { "Kayıtların yedeği duruyor: $($latest.FullName)" } else { "Kayıtlar duruyor: $data" }
    throw "Eski sürüme dönülemedi, sunucu şu an çalışmıyor olabilir. $kept`nHiçbir şeyi silme. Bilgisayarı yeniden başlat ve Kur.cmd dosyasına yeniden çift tıkla. Yine olmazsa bu pencerenin ekran görüntüsünü gönder.`nTeknik bilgi: $_"
  }
}

function Complete-LastUpdate {
  if (-not (Test-Unfinished)) { return }
  Write-Host 'Son güncelleme yarım kalmış, önce o tamamlanıyor...'
  $isHealthy = $false
  if (Test-Path -LiteralPath $program) {
    try {
      Suspend-Server -ByHand
      Open-Database
      Invoke-Tool $program 'setup.mjs' -Admin | Out-Null
      if ((Get-PendingCount $program) -eq 0) {
        Start-Server
        $isHealthy = Wait-Healthy (Read-Settings $program)
      }
      if ($isHealthy) { Save-HealthyMark }
    } catch { $isHealthy = Test-Path -LiteralPath $healthyMark }
  }
  if ($isHealthy) { Complete-Installation } else { Restore-OldVersion }
}

function Remove-Program {
  Remove-Tasks
  Remove-Database
  foreach ($folder in $previous, $program) { Remove-Folder $folder }
}

function Read-UpdateSize($settings) {
  $problem = 'Güncelleme başlayamadı, çünkü veritabanı açılamadı veya güncellemeye hazırlanamadı. Kurulu sürüm ve kayıtlar yerinde duruyor. Bu pencerenin ekran görüntüsünü gönder.'
  try {
    Open-Database
    Invoke-Tool $program 'setup.mjs' -Admin | Out-Null
    $problem = 'Güncelleme başlayamadı, çünkü paket veritabanının durumunu okuyamadı. Kurulu sürüm ve kayıtlar yerinde duruyor. Bu pencerenin ekran görüntüsünü gönder.'
    Get-PendingCount $next
  } catch {
    $reason = $_
    if ("$reason".Contains('which this version does not know')) {
      $problem = 'Bu paket kurulu sürümün yerine geçemiyor, çünkü daha eski bir paket. Güncelleme yapılmadı, kurulu sürüm ve kayıtlar yerinde duruyor. En yeni klasördeki Kur.cmd dosyasına çift tıkla. Zaten en yenisiyse bu pencerenin ekran görüntüsünü gönder.'
    }
    if (-not (Read-LocalHealth $settings.port) -or -not (Test-Task $databaseTask)) {
      Register-Tasks
      Start-Server
    }
    throw "$problem`nTeknik bilgi: $reason"
  }
}

function Install-Program($settings) {
  $isUpdate = Test-Path -LiteralPath $healthyMark
  $hadData = Test-Path -LiteralPath $databaseData
  if ($isUpdate) { $pending = Read-UpdateSize $settings }
  try {
    if ($isUpdate) {
      Write-Host 'Eski sürüm durduruluyor ve kayıtlar yedekleniyor...'
      Suspend-Server
      Save-File (Join-Path $program $noteName) (Backup-Database $next)
      if ($pending -gt 0) { Register-Tasks -ByHand }
      Stop-Database
      Remove-Folder $previous
      Move-Folder $program $previous
    }
    Move-Folder $next $program
    Write-Host 'Veritabanı hazırlanıyor...'
    Initialize-Database $settings
    Write-DatabaseConfig $settings
    Open-Database
    Update-Database -IsUpdate:$isUpdate -HadData:$hadData
    Write-Host 'Sunucu başlatılıyor...'
    if (-not $isUpdate) { Register-Tasks -OnlyAtStartup }
    Start-Server
    if (-not (Wait-Healthy $settings)) { throw 'Yeni sunucu sağlıklı çalışmadı.' }
    Save-HealthyMark
  } catch {
    Write-Failure $_ 'Yapılanlar geri alınıyor.'
    if (-not $isUpdate) {
      Remove-Program
      Remove-Folder $next
      $kept = if ($hadData) { " Kayıtlar duruyor: $data." }
      $log = if (Test-Path -LiteralPath "$logs\sunucu.log") { " Ayrıntılar: $logs\sunucu.log" }
      throw "Kurulum geri alındı.$kept Bu pencerenin ekran görüntüsünü gönder.$log"
    }
    Restore-OldVersion
    if (Wait-Healthy (Read-Settings $program)) {
      throw "Güncelleme yapılamadı. Eski sürüm yeniden çalışıyor, kayıtlar duruyor. Ayrıntılar: $logs\sunucu.log"
    }
    throw "Güncelleme yapılamadı ve eski sürüm de açılmadı. Kayıtlar duruyor. Bu pencerenin ekran görüntüsünü gönder. Ayrıntılar: $logs\sunucu.log"
  }
  Complete-Installation
}

function Install-Package($settings) {
  Initialize-Folders
  Initialize-Settings $settings
  Complete-LastUpdate
  if (-not (Test-Path -LiteralPath $healthyMark)) { Remove-Program }
  Stop-NextProgram
  Remove-Folder $next
  Copy-Item -LiteralPath (Join-Path $source 'program') -Destination $next -Recurse
  foreach ($name in 'saglam.txt', $noteName, $startedName) { Remove-File (Join-Path $next $name) }
  Protect-Program $next
  Install-Program $settings
  foreach ($name in $commandNames) {
    Remove-File (Join-Path $root $name)
    Copy-Item -LiteralPath (Join-Path $source $name) -Destination $root
  }
}

if (-not (Test-Administrator)) {
  Start-AsAdministrator $PSCommandPath
  exit
}

$exitCode = 0
$lock = $null
$state = 'Hiçbir şey değiştirilmedi.'
try {
  $lock = Enter-Setup
  Assert-OurFolder
  Assert-Source
  $settings = Read-Settings $PSScriptRoot
  Assert-Ready $settings

  Write-Host "VaxenPing $($settings.version) kuruluyor. Birkaç dakika sürebilir."
  Write-Host 'Bu pencereyi kapatma.' -ForegroundColor Cyan
  $state = 'Kurulum yarım kaldı, hiçbir kayıt silinmedi. Kur.cmd dosyasına yeniden çift tıklayabilirsin.'
  Install-Package $settings

  Write-Host ''
  Write-Host "Tamam. VaxenPing $($settings.version) çalışıyor ve bilgisayar açılınca kendisi başlar." -ForegroundColor Green
  Write-Host "Durumu görmek için: $root\Durum.cmd"
} catch {
  $exitCode = 1
  Write-Host ''
  Write-Host 'Olmadı.' -ForegroundColor Red
  Write-Failure $_ $state
} finally {
  if ($lock) { $lock.ReleaseMutex() }
}

if (-not $Quiet) { Read-Host 'Kapatmak için Enter tuşuna bas' | Out-Null }
exit $exitCode
