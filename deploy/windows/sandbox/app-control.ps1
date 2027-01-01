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

function Read-SmartAppControl([string]$postgres) {
  $value = (Get-ItemProperty -LiteralPath 'HKLM:\SYSTEM\CurrentControlSet\Control\CI\Policy').VerifiedAndReputablePolicyState
  $start = try { "$(& $postgres --version)" } catch { "blocked, $($_.Exception.Message)" }
  [pscustomobject]@{
    IsOff = $value -eq 0 -and $start -like 'postgres (PostgreSQL) 18.*'
    Text = "state $value, postgres.exe: $start"
  }
}

function Disable-SmartAppControl {
  Assert-Sandbox
  Set-ItemProperty -LiteralPath 'HKLM:\SYSTEM\CurrentControlSet\Control\CI\Policy' -Name VerifiedAndReputablePolicyState -Value 0 -Type DWord
  Update-AppControl
}
