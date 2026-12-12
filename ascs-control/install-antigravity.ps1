# ติดตั้ง ascs-control ลง Antigravity IDE (รันซ้ำได้ · ใช้ได้ทั้ง laptop F: และ home server C:) — โดย ลุงพี
$ErrorActionPreference = 'Stop'
$server = Join-Path $PSScriptRoot 'src\index.mjs'
$cfg = Join-Path $env:USERPROFILE '.gemini\config\mcp_config.json'
New-Item -ItemType Directory -Force (Split-Path $cfg) | Out-Null
$j = if (Test-Path $cfg) { Copy-Item $cfg "$cfg.bak-$(Get-Date -Format yyyyMMddHHmm)"; Get-Content $cfg -Raw -Encoding utf8 | ConvertFrom-Json } else { [pscustomobject]@{ mcpServers = [pscustomobject]@{} } }
if (-not $j.mcpServers) { $j | Add-Member mcpServers ([pscustomobject]@{}) }
$entry = [pscustomobject]@{ command = 'node'; args = @($server) }
if ($j.mcpServers.PSObject.Properties['ascs-control']) { $j.mcpServers.'ascs-control' = $entry } else { $j.mcpServers | Add-Member 'ascs-control' $entry }
[IO.File]::WriteAllText($cfg, ($j | ConvertTo-Json -Depth 6), (New-Object Text.UTF8Encoding $false))
Write-Host "ตั้งค่าแล้ว: $cfg -> $server"
Write-Host 'ใน Antigravity IDE: แผง Agent > ... > MCP Servers > Refresh (หรือปิดเปิด Antigravity ใหม่)'
