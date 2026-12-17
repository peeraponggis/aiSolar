# start-lungpee-stack.ps1 - autostart (user Startup folder, runs hidden at logon)
# Starts, only if not already running:
#   1) OpenCode background serve  http://127.0.0.1:4096  (opencode.exe serve)
#   2) oc-bridge                  http://127.0.0.1:4097/oc (node oc-bridge.mjs)
#   3) lungpee-agent              F:\LocalAI\lungpee-agent\agent.py (pythonw)
# ASCII only on purpose: Windows PowerShell 5.1 reads BOM-less .ps1 as ANSI.
$ErrorActionPreference = 'SilentlyContinue'
$oc    = 'F:\LocalAI\tools\opencode'
$log   = Join-Path $oc 'autostart.log'
$stamp = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
function Log($m) { Add-Content -Path $log -Value "$stamp $m" -Encoding ASCII }
function Port-Up($p) {
    $c = New-Object System.Net.Sockets.TcpClient
    try { $c.Connect('127.0.0.1', $p); $true } catch { $false } finally { $c.Close() }
}

# 1) OpenCode serve :4096 (same XDG env as OC-Background-Serve.bat / oc_runner.py)
if (Port-Up 4096) { Log 'serve 4096 already up - skip' }
else {
    $env:XDG_CONFIG_HOME = "$oc\home\config"
    $env:XDG_DATA_HOME   = "$oc\home\data"
    $env:XDG_CACHE_HOME  = "$oc\home\cache"
    $env:XDG_STATE_HOME  = "$oc\home\state"
    $env:OPENCODE_CONFIG = "$oc\home\config\opencode\opencode.json"
    $p = Start-Process -FilePath "$oc\node_modules\opencode-ai\bin\opencode.exe" `
            -ArgumentList 'serve','--port','4096','--hostname','127.0.0.1' `
            -WorkingDirectory "$oc\ascs-work" -WindowStyle Hidden `
            -RedirectStandardOutput "$oc\serve-4096.out.log" `
            -RedirectStandardError  "$oc\serve-4096.err.log" -PassThru
    Log "serve 4096 started PID=$($p.Id)"
}

# 2) oc-bridge :4097
if (Port-Up 4097) { Log 'oc-bridge 4097 already up - skip' }
else {
    $p = Start-Process -FilePath 'C:\Program Files\nodejs\node.exe' `
            -ArgumentList 'F:\LocalAI\aiSolar\design-auto\scripts\oc-bridge\oc-bridge.mjs' `
            -WorkingDirectory "$oc\ascs-work" -WindowStyle Hidden `
            -RedirectStandardOutput "$oc\oc-bridge.out.log" `
            -RedirectStandardError  "$oc\oc-bridge.err.log" -PassThru
    Log "oc-bridge 4097 started PID=$($p.Id)"
}

# 3) lungpee-agent (it also has a single-instance mutex, so this is doubly safe)
$agentRunning = Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'lungpee-agent\\agent\.py' }
if ($agentRunning) { Log 'lungpee-agent already running - skip' }
else {
    $pyw = 'C:\Users\Lenovo\AppData\Local\Python\pythoncore-3.14-64\pythonw.exe'
    if (-not (Test-Path $pyw)) { $pyw = (Get-Command pythonw).Source }
    $p = Start-Process -FilePath $pyw -ArgumentList 'F:\LocalAI\lungpee-agent\agent.py' `
            -WorkingDirectory 'F:\LocalAI\lungpee-agent' -WindowStyle Hidden -PassThru
    Log "lungpee-agent started PID=$($p.Id) via $pyw"
}
Log 'done'
