# install-oc.ps1 — ติดตั้งค่าตั้ง OpenCode (โมเดลฟรี + agents + กฎ) สำหรับเครื่องอื่น (ลุงพีสั่ง 15 ธ.ค. 2569)
# ใช้: powershell -ExecutionPolicy Bypass -File install-oc.ps1 [-Drive F|C] [-SkipSkills]
# คีย์ทุกตัวอ่านจาก Environment Variables ของเครื่องนั้น (REQUESTY_API_KEY / NVIDIA_API_KEY / OPENROUTER_API_KEY / CLOUDFLARE_ACCOUNT_ID) — ไม่อยู่ในไฟล์ชุดนี้
param(
  [string]$Drive = '',
  [string]$TargetConfig = '',
  [switch]$SkipSkills
)
$ErrorActionPreference = 'Stop'
chcp 65001 > $null
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$root = $PSScriptRoot
if (-not $Drive) {
  if (Test-Path 'F:\LocalAI\skills\install-skills.ps1') { $Drive = 'F' }
  elseif (Test-Path 'C:\LocalAI\skills\install-skills.ps1') { $Drive = 'C' }
  else { throw 'หาโฟลเดอร์ LocalAI ไม่เจอ (ต้องมี skills\install-skills.ps1) — ระบุ -Drive เอง' }
}
$localai = "${Drive}:\LocalAI"
Write-Host "LocalAI ที่ใช้: $localai"

if (-not $TargetConfig) { $TargetConfig = Join-Path $env:USERPROFILE '.config\opencode\opencode.json' }
$tpl = Join-Path $root 'opencode.template.json'
if (-not (Test-Path $tpl)) { throw "ไม่พบแม่แบบ $tpl" }
$text = [IO.File]::ReadAllText($tpl, [Text.Encoding]::UTF8) -replace '\{\{LOCALAI_DRIVE\}\}', $Drive
try { $null = $text | ConvertFrom-Json } catch { throw "แม่แบบไม่ผ่านการตรวจ JSON: $($_.Exception.Message)" }

$dir = Split-Path $TargetConfig -Parent
New-Item -ItemType Directory -Force -Path $dir | Out-Null
if (Test-Path $TargetConfig) {
  $bak = "$TargetConfig.bak-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
  Copy-Item $TargetConfig $bak -Force
  Write-Host "สำรองของเดิมไว้ที่ $bak"
}
[IO.File]::WriteAllText($TargetConfig, $text, (New-Object Text.UTF8Encoding $false))
Write-Host "เขียนค่าตั้ง OpenCode แล้ว: $TargetConfig"

# ไฟล์ความจำ session (เฉพาะเมื่อเครื่องนี้ยังไม่มี — ไม่ทับของเดิมที่ใหม่กว่า)
$memDst = Join-Path $localai 'notify\oc-session-memory.md'
$memSrc = Join-Path $root 'oc-session-memory.snapshot.md'
if ((Test-Path $memSrc) -and -not (Test-Path $memDst)) {
  New-Item -ItemType Directory -Force -Path (Split-Path $memDst -Parent) | Out-Null
  Copy-Item $memSrc $memDst
  Write-Host "คัดลอกไฟล์ความจำ session ไป $memDst"
}

# กฎ + สกิล (install-skills ติดตั้ง lungpee/ascs-rag ฯลฯ ให้ทุกตัวเอง)
$skills = Join-Path $localai 'skills\install-skills.ps1'
if (-not $SkipSkills -and (Test-Path $skills)) {
  & powershell -ExecutionPolicy Bypass -File $skills
} elseif ($SkipSkills) {
  Write-Host 'ข้ามการติดตั้งสกิลตามคำสั่ง -SkipSkills'
} else {
  Write-Host "ไม่พบ $skills — ข้าม (เครื่องนี้ต้อง clone repo LocalAI ก่อน)"
}

# เช็กคีย์จาก Environment (ไม่แสดงค่า)
foreach ($v in 'REQUESTY_API_KEY','NVIDIA_API_KEY','OPENROUTER_API_KEY','CLOUDFLARE_ACCOUNT_ID','CLOUDFLARE_API_TOKEN') {
  $val = [Environment]::GetEnvironmentVariable($v, 'User')
  if (-not $val) { $val = [Environment]::GetEnvironmentVariable($v, 'Process') }
  if ($val) { Write-Host "พบคีย์ $v" } else { Write-Host "ยังไม่มี $v (ตั้งด้วย [Environment]::SetEnvironmentVariable('$v','...','User') แล้วรีสตาร์ท OpenCode)" }
}
Write-Host 'เสร็จ — รีสตาร์ท OpenCode (ปิด/เปิดแอปใหม่) แล้วลองพิมพ์งานทดสอบ'
