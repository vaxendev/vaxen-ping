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

function Invoke-CiTool {
  $answer = (& "$env:SystemRoot\System32\CiTool.exe" @args --json) -join "`n"
  if ($LASTEXITCODE -ne 0) { throw "CiTool $args ended with ${LASTEXITCODE}: $answer" }
  $answer
}

function Read-SmartAppControl([string]$postgres) {
  $value = (Get-ItemProperty -LiteralPath 'HKLM:\SYSTEM\CurrentControlSet\Control\CI\Policy').VerifiedAndReputablePolicyState
  $policies = (Invoke-CiTool --list-policies | ConvertFrom-Json).Policies |
    Where-Object { $_.FriendlyName -like 'VerifiedAndReputable*' -and "$($_.IsEnforced)" -eq 'True' } |
    ForEach-Object { $_.FriendlyName }
  $start = try { "$(& $postgres --version)" } catch { "blocked, $($_.Exception.Message)" }
  [pscustomobject]@{
    IsOff = $value -eq 0 -and -not $policies -and $start -like 'postgres (PostgreSQL) 18.*'
    Text = "state $value, policy in force: $(if ($policies) { $policies -join ', ' } else { 'none' }), postgres.exe: $start"
  }
}

function Disable-SmartAppControl {
  Assert-Sandbox
  Set-ItemProperty -LiteralPath 'HKLM:\SYSTEM\CurrentControlSet\Control\CI\Policy' -Name VerifiedAndReputablePolicyState -Value 0 -Type DWord
  Invoke-CiTool --refresh | Out-Null
}
