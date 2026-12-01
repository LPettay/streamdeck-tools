# Starts the state helper at every logon, with no window and no administrator rights,
# and starts it now. Adds one shortcut to this user's Startup folder; nothing else.
#   powershell -ExecutionPolicy Bypass -File install.ps1 [-NoStart]
# Undo with uninstall.ps1.
param([switch]$NoStart)

$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$launcher = Join-Path $here 'start-hidden.vbs'
$shortcutPath = Join-Path ([Environment]::GetFolderPath('Startup')) 'Stream Deck state helper.lnk'
$wscript = Join-Path $env:SystemRoot 'System32\wscript.exe'
$health = 'http://127.0.0.1:840/health'

if (-not (Get-Command node.exe -ErrorAction SilentlyContinue)) {
    throw 'node.exe is not on the PATH. Install Node.js for Windows first.'
}

$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = $wscript
$shortcut.Arguments = '"' + $launcher + '"'
$shortcut.WorkingDirectory = $here
$shortcut.Description = 'Answers the Stream Deck buttons'' state polls (streamdeck-tools)'
$shortcut.Save()
"Startup shortcut: $shortcutPath"

function Test-Helper {
    try { (Invoke-WebRequest -UseBasicParsing -Uri $health -TimeoutSec 2).StatusCode -eq 200 } catch { $false }
}

if ($NoStart) { 'Not started now (-NoStart). It starts at the next logon.'; return }

if (Test-Helper) {
    'The helper is already running.'
} else {
    Start-Process -FilePath $wscript -ArgumentList ('"' + $launcher + '"') -WorkingDirectory $here
    $up = $false
    foreach ($try in 1..20) {
        Start-Sleep -Milliseconds 500
        if (Test-Helper) { $up = $true; break }
    }
    if (-not $up) { throw "The helper did not answer at $health. See state-helper.log beside this script." }
    'The helper is running.'
}

foreach ($path in '/monitor/mode', '/atem/state', '/game-mode', '/audio-follow', '/projector') {
    try {
        $r = Invoke-WebRequest -UseBasicParsing -Uri ('http://127.0.0.1:840' + $path) -TimeoutSec 8
        '{0,-14} {1}' -f $path, (($r.Content -replace '\s+', ' ').Trim())
    } catch {
        '{0,-14} no answer: {1}' -f $path, $_.Exception.Message
    }
}
