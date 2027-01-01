function Get-SandboxPlace {
  [pscustomobject]@{
    User = [Environment]::UserName
    Script = $PSScriptRoot
    HasFolders = (Test-Path -LiteralPath 'C:\Sinama\scenario.ps1') -and (Test-Path -LiteralPath 'C:\Sonuc')
  }
}

function Assert-Sandbox {
  $place = Get-SandboxPlace
  if ($place.User -ne 'WDAGUtilityAccount' -or $place.Script -ne 'C:\Sinama' -or -not $place.HasFolders) {
    throw 'This script runs only in Windows Sandbox'
  }
}

function Update-AppControl {
  & "$env:SystemRoot\System32\CiTool.exe" --refresh --json | Out-Null
  'CiTool --refresh ended with 0x{0:X}' -f $LASTEXITCODE
}

function Read-SmartAppControl([string]$folder) {
  $value = (Get-ItemProperty -LiteralPath 'HKLM:\SYSTEM\CurrentControlSet\Control\CI\Policy').VerifiedAndReputablePolicyState
  $start = try { "$(& (Join-Path $folder 'postgres\bin\postgres.exe') --version)" } catch { "blocked, $($_.Exception.Message)" }
  $module = Join-Path $folder 'app\server\node_modules\argon2\prebuilds\win32-x64\argon2.glibc.node'
  $argon = try { "$(& (Join-Path $folder 'node.exe') -p 'try { typeof require(process.argv[1]) } catch (error) { error.message }' $module)" } catch { "$_" }
  [pscustomobject]@{
    IsOff = $value -eq 0 -and $start -like 'postgres (PostgreSQL) 18.*' -and $argon -in 'object', 'function'
    Text = "state $value, postgres.exe: $start, argon2: $argon"
  }
}

function Disable-SmartAppControl {
  Assert-Sandbox
  Set-ItemProperty -LiteralPath 'HKLM:\SYSTEM\CurrentControlSet\Control\CI\Policy' -Name VerifiedAndReputablePolicyState -Value 0 -Type DWord
  Update-AppControl
}
