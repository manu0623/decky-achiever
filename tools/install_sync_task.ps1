# Register a Windows scheduled task that refreshes the backlog CSV from the Deck.
# Run: powershell -NoProfile -ExecutionPolicy Bypass -File tools/install_sync_task.ps1
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$bun = $env:FREEBUFF_BUN
if (-not $bun) { $bun = "C:\Users\manu0\AppData\Local\Programs\@codebufffreebuff-desktop\resources\bun\bun.exe" }
if (-not (Test-Path $bun)) { throw "bun not found: $bun" }

$taskName = "DeckBacklogSync"
$action = New-ScheduledTaskAction -Execute $bun -Argument "tools/update_backlog.js" -WorkingDirectory $root
$t1 = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$t1.Delay = "PT2M"
$t2 = New-ScheduledTaskTrigger -Daily -At 12:00
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 20) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger @($t1, $t2) -Settings $settings -Description "Refresh the Steam Deck backlog CSV and ROM list from the Deck." -Force | Out-Null
Write-Output "Task '$taskName' registered: runs at logon (+2 min) and daily at 12:00."
Get-ScheduledTask -TaskName $taskName | Select-Object TaskName, State | Format-Table -AutoSize
