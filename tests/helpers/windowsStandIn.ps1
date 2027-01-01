if (-not $env:TEST_ROOT -or $root -ne $env:TEST_ROOT) { throw 'The test would use the real folder' }
if (Test-Administrator) { throw 'This test must not run with administrator rights' }
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false

$standIn = $env:TEST_STAND_IN
$standInCut = "$env:TEST_CUT"
$standInCutFile = Join-Path $standIn 'cut.txt'
$standInProgram = ${function:Invoke-Program}

function Test-Administrator { $true }
function Start-AsAdministrator { throw 'The test must not ask for administrator rights' }
function Test-TrustedOwner { $true }
function Invoke-Icacls {}

function Write-Call([string]$text) {
  [IO.File]::AppendAllText((Join-Path $standIn 'calls.txt'), "$text`n")
}

function Stop-Myself {
  [IO.File]::WriteAllText($standInCutFile, $standInCut)
  [Diagnostics.Process]::GetCurrentProcess().Kill()
  Start-Sleep -Seconds 60
}

function Invoke-AsMachine([scriptblock]$work) {
  $outer = @{
    DATABASE_URL = $env:TEST_OUTER_URL
    DATABASE_ADMIN_URL = $env:TEST_OUTER_URL
    PGHOST = '127.0.0.1'
    PGPORT = $env:TEST_OUTER_PORT
  }
  foreach ($name in $outer.Keys) { [Environment]::SetEnvironmentVariable($name, $outer[$name]) }
  try { & $work } finally {
    foreach ($name in $outer.Keys) { [Environment]::SetEnvironmentVariable($name, $null) }
  }
}

function Invoke-Program([string]$file, [string[]]$arguments) {
  $done = [pscustomobject]@{ ExitCode = 0; Output = ''; Error = '' }
  $service = Join-Path $standIn 'service.txt'
  $name = Split-Path $file -Leaf
  if ($name -eq 'sc.exe' -and $arguments[0] -ne 'showsid') {
    if ($arguments[0] -eq 'delete') { [IO.File]::Delete($service) }
    return $done
  }
  if ($name -eq 'pg_ctl.exe') {
    $folder = $arguments[[Array]::IndexOf($arguments, '-D') + 1]
    [IO.File]::WriteAllText($service, "`"$file`" runservice -N `"$databaseService`" -D `"$folder`" -W")
    return $done
  }
  if ($name -eq 'node.exe') { $name = Split-Path ($arguments | Where-Object { $_ -like '*.mjs' } | Select-Object -First 1) -Leaf }
  if ($arguments -contains '--pending') { $name = 'pending' }
  Write-Call $name
  $result = & $standInProgram $file $arguments
  if ($standInCut -eq "after $name") { Stop-Myself }
  $result
}

function Get-DatabaseService {
  $file = Join-Path $standIn 'service.txt'
  if (Test-Path -LiteralPath $file) { [pscustomobject]@{ PathName = [IO.File]::ReadAllText($file) } }
}

function Get-ServiceStatus {
  if (@(Get-DatabaseProcess).Count -gt 0) { 'Running' } else { 'Stopped' }
}

function Invoke-DatabaseControl([string]$action) {
  $process = Start-Process (Join-Path $program 'postgres\bin\pg_ctl.exe') "$action -D `"$databaseData`" -W" -WindowStyle Hidden -PassThru
  $process.Handle | Out-Null
  $process.WaitForExit()
  if ($process.ExitCode -ne 0) { throw "pg_ctl $action ended with $($process.ExitCode)" }
}

function Get-Service {
  $service = [pscustomobject]@{ Name = $databaseService }
  $service | Add-Member ScriptProperty Status { Get-ServiceStatus }
  $service | Add-Member ScriptMethod Stop { Invoke-DatabaseControl 'stop -m fast' }
  $service | Add-Member ScriptMethod WaitForStatus {
    $end = (Get-Date).Add($args[1])
    while ((Get-ServiceStatus) -ne $args[0]) {
      if ((Get-Date) -gt $end) { throw "The database is not $($args[0])" }
      Start-Sleep -Milliseconds 100
    }
  }
  $service
}

function Start-Service {
  if ((Get-ServiceStatus) -eq 'Running') { return }
  Write-Call 'start database'
  Invoke-AsMachine { Invoke-DatabaseControl 'start' }
}

function Get-TaskProcess($task) {
  if ($task.ProcessId) { Get-Process -Id $task.ProcessId -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $task.Execute } }
}

function Save-Task($task) {
  [IO.File]::WriteAllText((Join-Path $standIn "$($task.TaskName).json"), ($task | ConvertTo-Json))
}

function New-ScheduledTaskPrincipal {}
function New-ScheduledTaskSettingsSet {}

function New-ScheduledTaskAction($Execute, $Argument, $WorkingDirectory) {
  [pscustomobject]@{ Execute = $Execute; Argument = $Argument; WorkingDirectory = $WorkingDirectory }
}

function New-ScheduledTaskTrigger([switch]$AtStartup, [switch]$Once, [switch]$Daily, $At, $RepetitionInterval) {
  if ($AtStartup) { 'startup' } elseif ($Daily) { 'daily' } else { 'repeated' }
}

function Get-ScheduledTask {
  [CmdletBinding()]
  param($TaskName)
  $file = Join-Path $standIn "$TaskName.json"
  if (Test-Path -LiteralPath $file) { [IO.File]::ReadAllText($file) | ConvertFrom-Json }
}

function Register-ScheduledTask($TaskName, $Principal, $Action, $Trigger, $Settings, $Description, [switch]$Force) {
  Save-Task ([pscustomobject]@{
    TaskName = $TaskName
    State = 'Ready'
    Triggers = @($Trigger | Where-Object { $_ })
    Execute = $Action.Execute
    Argument = $Action.Argument
    WorkingDirectory = $Action.WorkingDirectory
    ProcessId = (Get-ScheduledTask -TaskName $TaskName).ProcessId
  })
}

function Start-ScheduledTask($TaskName) {
  $task = Get-ScheduledTask -TaskName $TaskName
  if (-not $task -or $task.State -eq 'Disabled') { throw "The task $TaskName cannot start" }
  if (Get-TaskProcess $task) { return }
  Write-Call "start $TaskName"
  $process = Invoke-AsMachine { Start-Process $task.Execute $task.Argument -WorkingDirectory $task.WorkingDirectory -WindowStyle Hidden -PassThru }
  $task.ProcessId = $process.Id
  Save-Task $task
}

function Stop-ScheduledTask($TaskName) {
  $process = Get-TaskProcess (Get-ScheduledTask -TaskName $TaskName)
  if (-not $process) { return }
  $process | Stop-Process -Force -ErrorAction SilentlyContinue
  if ($env:TEST_STOPS_ONLY_MAIN -or $TaskName -ne $serverTask) { return }
  Get-OwnProcess | Stop-Process -Force -ErrorAction SilentlyContinue
}

function Disable-ScheduledTask($TaskName) {
  $task = Get-ScheduledTask -TaskName $TaskName
  $task.State = 'Disabled'
  Save-Task $task
}

function Unregister-ScheduledTask($TaskName, $Confirm) {
  [IO.File]::Delete((Join-Path $standIn "$TaskName.json"))
}

function Get-HalfStartedDatabase([string]$folder) {
  Get-WmiObject Win32_Process -Filter "Name='postgres.exe'" |
    Where-Object { -not $_.ExecutablePath -and "$($_.CommandLine)".Replace('/', '\').StartsWith("`"$folder\", [StringComparison]::OrdinalIgnoreCase) } |
    ForEach-Object { Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue }
}

function Stop-Below([string]$folder) {
  $end = (Get-Date).AddSeconds(60)
  while ($processes = @(Get-ProcessBelow $folder) + @(Get-HalfStartedDatabase $folder)) {
    if ((Get-Date) -gt $end) { throw "These processes below $folder did not end in 60 seconds: $(($processes | ForEach-Object { "$($_.Name) $($_.Id)" }) -join ', ')" }
    Get-OldestFirst $processes | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 100
  }
}

function Restart-Machine {
  Stop-Below $root
  if (-not (Test-Path -LiteralPath $program)) { return }
  if (Get-DatabaseService) { Start-Service }
  $task = Get-ScheduledTask -TaskName $serverTask
  if ($task.Triggers -contains 'startup') { Start-ScheduledTask -TaskName $serverTask }
}

foreach ($name in 'Stop-Service', 'Set-Service', 'New-Service', 'Restart-Service', 'Suspend-Service', 'Resume-Service') {
  Set-Item "function:$name" ([scriptblock]::Create("throw 'The test must not reach $name'"))
}
foreach ($name in 'Register-ScheduledTask', 'Start-ScheduledTask', 'Stop-ScheduledTask', 'Disable-ScheduledTask', 'Unregister-ScheduledTask', 'Get-ScheduledTask', 'Start-Service', 'Stop-Service', 'Get-Service') {
  $command = Get-Command $name
  if ($command.CommandType -ne 'Function' -or $command.Module) { throw "The real $name can be reached" }
}

if ($standInCut -match '^before (\S+) (\d+)$') {
  $global:standInLeft = [int]$Matches[2]
  $global:standInMark = @($standInCutFile, $standInCut)
  Set-PSBreakpoint -Command $Matches[1] -Action {
    $global:standInLeft--
    if ($global:standInLeft -eq 0) {
      [IO.File]::WriteAllText($global:standInMark[0], $global:standInMark[1])
      [Diagnostics.Process]::GetCurrentProcess().Kill()
      [Threading.Thread]::Sleep(60000)
    }
  } | Out-Null
}
