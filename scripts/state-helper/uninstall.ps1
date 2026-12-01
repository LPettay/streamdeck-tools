# Removes the Startup shortcut that install.ps1 added and stops the running helper.
# Put the buttons back first (restore-buttons.js), or they will show an alert on every poll.
#   powershell -ExecutionPolicy Bypass -File uninstall.ps1
$ErrorActionPreference = 'Stop'
$shortcutPath = Join-Path ([Environment]::GetFolderPath('Startup')) 'Stream Deck state helper.lnk'

if (Test-Path -LiteralPath $shortcutPath) {
    Remove-Item -LiteralPath $shortcutPath
    "Removed $shortcutPath"
} else {
    'No Startup shortcut to remove.'
}

# The launcher first, so it does not start the helper again; then the helper itself.
# Its window lookup (a PowerShell it started) ends by itself when the helper is gone.
$stopped = 0
foreach ($pattern in '*state-helper\start-hidden.vbs*', '*state-helper\server.js*') {
    $found = Get-CimInstance Win32_Process -Filter "Name = 'wscript.exe' OR Name = 'node.exe'" |
        Where-Object { $_.CommandLine -like $pattern }
    foreach ($p in $found) {
        Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
        $stopped += 1
    }
}
"Stopped $stopped helper process(es)."
