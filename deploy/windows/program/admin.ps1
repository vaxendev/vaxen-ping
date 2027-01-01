param([switch]$Quiet, [string]$Username)
. (Join-Path $PSScriptRoot 'common.ps1')

function Grant-Admin([string]$name) {
  $name = $name.Trim()
  if (-not $name) { throw 'Kullanıcı adı yazılmadı, hiçbir şey değiştirilmedi.' }
  try {
    Invoke-Tool $program 'grant-admin.mjs' @($name) | Out-Null
  } catch {
    if ("$_" -match 'User not found') {
      throw "$name adında bir kullanıcı yok. Hiçbir şey değiştirilmedi. Önce internet sayfasından bu adla kayıt ol, sonra Yonetici.cmd dosyasını yeniden aç."
    }
    throw
  }
}

if (-not (Test-Administrator)) {
  Start-AsAdministrator $PSCommandPath
  exit
}

$exitCode = 0
$lock = $null
try {
  $lock = Enter-Setup
  Assert-OurFolder
  Assert-Finished
  if (-not $Username -and -not $Quiet) { $Username = Read-Host 'Yönetici yapılacak kullanıcının adı' }
  Grant-Admin $Username
  Write-Host "Tamam. $($Username.Trim()) artık yönetici." -ForegroundColor Green
} catch {
  $exitCode = 1
  Write-Failure $_ 'Yönetici yetkisi verilemedi. Durum.cmd ile sunucunun çalıştığına bak ve yeniden dene.'
} finally {
  if ($lock) { $lock.ReleaseMutex() }
}

if (-not $Quiet) { Read-Host 'Kapatmak için Enter tuşuna bas' | Out-Null }
exit $exitCode
