param([switch]$Quiet)
. (Join-Path $PSScriptRoot 'common.ps1')

function Hide-Secret([string]$text) {
  $text -replace '://\S*@', '://***@'
}

function Write-LastLog {
  $file = Join-Path $logs 'sunucu.log'
  if (-not (Test-Path -LiteralPath $file)) { return }
  Write-Host ''
  Write-Host "Son satırlar, $file"
  Get-Content -LiteralPath $file -Tail 15 -Encoding UTF8 | ForEach-Object { Write-Host (Hide-Secret $_) }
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
  Assert-Finished
  if (-not (Test-Path -LiteralPath $settingsFile)) {
    throw "$settingsFile dosyası yok. Sana verilen klasördeki Kur.cmd dosyasına çift tıkla, dosya yeniden oluşturulur."
  }
  Assert-NoLink $settingsFile
  if (-not $Quiet) {
    Write-Host 'Ayar dosyası Not Defteri ile açılıyor. Değiştir, kaydet ve Not Defteri penceresini kapat.'
    Start-Process "$env:SystemRoot\System32\notepad.exe" -ArgumentList "`"$settingsFile`"" -Wait
  }

  $state = 'Sunucu şu an çalışmıyor olabilir, kayıtlar duruyor. Ayarlar.cmd dosyasını yeniden aç.'
  Set-SettingsAccess
  Write-Host 'Sunucu yeni ayarlarla yeniden başlatılıyor...'
  Stop-Tasks
  Start-ScheduledTask -TaskName $serverTask
  if (-not (Wait-Healthy (Read-Settings $program))) {
    Write-LastLog
    throw 'Sunucu bu ayarlarla açılmadı. Ayarlar.cmd dosyasını yeniden aç, son değiştirdiğin satırı düzelt ve kaydet.'
  }
  Write-Host 'Tamam. Sunucu yeni ayarlarla çalışıyor.' -ForegroundColor Green
} catch {
  $exitCode = 1
  Write-Host ''
  Write-Failure $_ $state
} finally {
  if ($lock) { $lock.ReleaseMutex() }
}

if (-not $Quiet) { Read-Host 'Kapatmak için Enter tuşuna bas' | Out-Null }
exit $exitCode
