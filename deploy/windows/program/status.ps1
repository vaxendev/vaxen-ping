param([switch]$Quiet)
. (Join-Path $PSScriptRoot 'common.ps1')

function Write-Result([string]$name, [string]$text, [bool]$isGood) {
  Write-Host ($name.PadRight(18)) -NoNewline
  Write-Host $text -ForegroundColor $(if ($isGood) { 'Green' } else { 'Yellow' })
}

function Test-RestartsSoon($task) {
  $null -ne $task -and $task.State -ne 'Disabled' -and @($task.Triggers).Count -gt 1 -and (Test-Path -LiteralPath $healthyMark)
}

function Write-NextStep([string]$start) {
  $folder = if (Test-Path -LiteralPath $healthyMark) { [IO.File]::ReadAllText($healthyMark).Trim() }
  if ($folder -and (Test-Path -LiteralPath (Join-Path $folder 'Kur.cmd'))) {
    Write-Host "$start şu dosyaya çift tıkla: $folder\Kur.cmd"
  } else {
    Write-Host "$start sana verilen klasördeki Kur.cmd dosyasına çift tıkla."
  }
}

function Read-Address([string]$text) {
  $address = $null
  if ($text -match '^(\d+\.\d+\.\d+\.\d+|[0-9a-f:.]*:[0-9a-f:.]*)$' -and [Net.IPAddress]::TryParse($text, [ref]$address)) {
    , $address.GetAddressBytes()
  }
}

function Test-AddressInList([string]$address, [string[]]$list) {
  $bytes = Read-Address $address
  if (-not $bytes) { return $false }
  foreach ($entry in $list) {
    $base, $prefix = "$entry".Trim() -split '/', 2
    $range = Read-Address $base
    if (-not $range -or $range.Length -ne $bytes.Length) { continue }
    if ($null -eq $prefix) { $prefix = "$($bytes.Length * 8)" }
    if ($prefix -notmatch '^\d{1,3}$' -or [int]$prefix -gt $bytes.Length * 8) { continue }
    $isInside = $true
    for ($index = 0; $index -lt $bytes.Length; $index++) {
      $bits = [Math]::Max(0, [Math]::Min(8, [int]$prefix - 8 * $index))
      $mask = (0xFF -shl (8 - $bits)) -band 0xFF
      if (($bytes[$index] -band $mask) -ne ($range[$index] -band $mask)) { $isInside = $false }
    }
    if ($isInside) { return $true }
  }
  return $false
}

function Get-OwnAddress {
  [Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() | ForEach-Object {
    $_.GetIPProperties().UnicastAddresses | ForEach-Object { ($_.Address.ToString() -split '%')[0] }
  }
}

function Get-UnblockedAddress([string]$hostName, [string[]]$blocked) {
  $addresses = try { [Net.Dns]::GetHostAddresses($hostName) } catch { @() }
  $addresses | ForEach-Object { $_.ToString() } |
    Where-Object { -not (Test-AddressInList $_ (@(Get-OwnAddress) + $blocked)) }
}

function Write-SettingsState($settings) {
  try {
    $state = Invoke-Tool $program 'describe-settings.mjs' | ConvertFrom-Json
  } catch {
    Write-Result 'Ayarlar' 'okunamadı, Ayarlar.cmd ile kontrol et' $false
    Write-Host "Teknik bilgi: $_"
    return
  }
  Write-Result 'E-posta' $(if ($state.mail) { 'ayarlandı' } else { 'ayarlanmadı, Ayarlar.cmd ile ayarlanır' }) $state.mail
  Write-Result 'Yeni kayıt' $(if ($state.registration) { 'açık, herkes hesap açabilir' } else { 'kapalı' }) $true
  $open = @(Get-UnblockedAddress ([Uri]$settings.publicOrigin).Host $state.blocked)
  if ($open.Count -gt 0) {
    Write-Host ''
    Write-Host "Dikkat: Sunucunun dış IP adresi ($($open -join ', ')) engelli adreslerde yok. Ayarlar.cmd dosyasını aç ve bu adresi BLOCKED_TARGET_IPS satırına yaz. Yoksa ziyaretçiler sunucuya kendi kendine istek attırabilir." -ForegroundColor Yellow
  }
}

if (-not (Test-Administrator)) {
  Start-AsAdministrator $PSCommandPath
  exit
}

$isGood = $false
try {
  if (-not (Test-Path -LiteralPath (Join-Path $program 'settings.json'))) {
    Write-Host 'VaxenPing bu bilgisayarda kurulu değil.' -ForegroundColor Yellow
    Write-NextStep 'Kurmak için'
  } else {
    $settings = Read-Settings $program
    $task = Get-ScheduledTask -TaskName $serverTask -ErrorAction SilentlyContinue
    $isRunning = $null -ne (Read-LocalHealth $settings.port) -and (Test-OnlyLocal $settings.port)
    $isDatabaseRunning = (Test-DatabaseService) -and (Get-Service -Name $databaseService).Status -eq 'Running'
    $isGood = $isRunning -and $isDatabaseRunning

    Write-Result 'Sunucu' $(if ($isRunning) { 'çalışıyor' } else { 'çalışmıyor' }) $isRunning
    Write-Result 'Veritabanı' $(if ($isDatabaseRunning) { 'çalışıyor' } else { 'çalışmıyor' }) $isDatabaseRunning
    $isAutomatic = $null -ne $task -and $task.State -ne 'Disabled' -and @($task.Triggers | Where-Object { $_ }).Count -gt 0
    Write-Result 'Kendisi başlar' $(if ($isAutomatic) { 'evet' } else { 'hayır' }) $isAutomatic
    Write-Result 'Sürüm' "$($settings.version) ($(([datetime]$settings.builtAt).ToString('dd.MM.yyyy HH:mm')))" $true

    $isPublic = $false
    try { $isPublic = (Read-Url "$($settings.publicOrigin)/api/health").Status -eq 200 } catch { $isPublic = $false }
    $publicText = if ($isPublic) { 'cevap veriyor' } else { 'bu bilgisayardan cevap gelmedi' }
    Write-Result 'İnternet adresi' "$($settings.publicOrigin): $publicText" $isPublic

    $backup = Get-ChildItem -LiteralPath $backups -File -Filter '*.dump' -ErrorAction SilentlyContinue |
      Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if ($backup) {
      Write-Result 'Son yedek' $backup.LastWriteTime.ToString('dd.MM.yyyy HH:mm') ($backup.LastWriteTime -gt (Get-Date).AddHours(-49))
    } else {
      Write-Result 'Son yedek' 'henüz yok, her gece 04:15 civarında alınır' $false
    }
    Write-SettingsState $settings

    if (-not $isGood -or -not $isAutomatic) {
      Write-Host ''
      Write-NextStep $(if (Test-RestartsSoon $task) { '5 dakika bekle ve yeniden bak. Hâlâ çalışmıyorsa' } else { 'Düzeltmek için' })
    }
  }
} catch {
  $isGood = $false
  Write-Failure $_ 'Durum okunamadı, hiçbir şey değiştirilmedi.'
}

if (-not $Quiet) { Read-Host 'Kapatmak için Enter tuşuna bas' | Out-Null }
exit $(if ($isGood) { 0 } else { 1 })
