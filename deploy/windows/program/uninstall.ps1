param([switch]$Quiet, [switch]$DeleteData)
. (Join-Path $PSScriptRoot 'common.ps1')
Set-Location $env:SystemRoot
[Environment]::CurrentDirectory = $env:SystemRoot

function Test-DeleteWord([string]$word) {
  $word -cin 'SIL', 'SİL', 'sil'
}

function Remove-Installation {
  Remove-Tasks
  Remove-Database
  Remove-File (Join-Path $previous 'saglam.txt')
  Remove-Folder $previous
  Stop-NextProgram
  Remove-Folder $next
  Remove-File $healthyMark
  Remove-Folder $program
  foreach ($name in $commandNames) { Remove-File (Join-Path $root $name) }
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
  if (-not (Test-Path -LiteralPath $root)) { throw 'VaxenPing bu bilgisayarda kurulu değil. Yapılacak bir şey yok.' }
  if (-not $Quiet) {
    Write-Host 'VaxenPing bu bilgisayardan kaldırılacak.'
    if ((Read-Host 'Devam etmek için EVET yaz') -cne 'EVET') { throw 'Vazgeçildi, hiçbir şey değiştirilmedi.' }
    Write-Host 'Kayıtlar, ayarlar ve yedekler normalde saklanır.'
    $DeleteData = Test-DeleteWord (Read-Host 'Onları da kalıcı olarak silmek için SİL yaz, saklamak için Enter tuşuna bas')
  }

  $state = "Kaldırma yarım kaldı$(if (-not $DeleteData) { ', kayıtlar duruyor' })."
  Remove-Installation
  if ($DeleteData) {
    Remove-Folder $root
    Write-Host 'VaxenPing, kayıtlar ve yedekler silindi.' -ForegroundColor Green
  } else {
    Write-Host "VaxenPing kaldırıldı. Kayıtlar, ayarlar ve yedekler duruyor: $data" -ForegroundColor Green
  }
} catch {
  $exitCode = 1
  Write-Failure $_ $state
} finally {
  if ($lock) { $lock.ReleaseMutex() }
}

if (-not $Quiet) { Read-Host 'Kapatmak için Enter tuşuna bas' | Out-Null }
exit $exitCode
