<#
.SYNOPSIS
  Starts the DNMS voice agent service locally, each in its own window:
  ngrok (public URL for Plivo) -> voice agent (:7862).

  ngrok's URL is written to voice-agent\.env as PUBLIC_BASE_URL before the agent starts.
  DNMS (pnpm dev, :3000) reaches the agent at http://localhost:7862 (VOICE_AGENT_URL in DNMS .env).
  Free ngrok runs one tunnel at a time: close sorry_call's or asap_call's ngrok first.

.EXAMPLE
  .\start-local.ps1
  .\start-local.ps1 -NoNgrok      # browser test / dry run only, no real calls
#>
param(
  [string]$NgrokDomain = "",
  [switch]$NoNgrok
)
$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$port = 7862
$agentEnv = Join-Path $root ".env"
$utf8 = New-Object System.Text.UTF8Encoding($false)

function Start-Window([string]$title, [string]$dir, [string]$command) {
  $script = "`$host.UI.RawUI.WindowTitle = '$title'; Set-Location '$dir'; $command"
  Start-Process powershell -ArgumentList @("-NoExit", "-NoProfile", "-Command", $script) | Out-Null
  Write-Host "started: $title"
}

function Test-Port([int]$p) {
  return [bool](Get-NetTCPConnection -State Listen -LocalPort $p -ErrorAction SilentlyContinue)
}

function Get-Tunnels {
  try { return (Invoke-RestMethod -Uri "http://127.0.0.1:4040/api/tunnels" -TimeoutSec 2).tunnels } catch { return @() }
}

if (-not (Test-Path $agentEnv)) { throw "voice-agent\.env is missing. Copy .env.example to .env and fill it in." }

if (-not $NoNgrok) {
  if (Test-Port 4040) {
    $other = Get-Tunnels | Where-Object { $_.config.addr -notmatch ":$port$" }
    if ($other) { throw "ngrok is already running for another port ($($other[0].config.addr)). Close that ngrok window and run this again." }
  } else {
    $ngrokArgs = if ($NgrokDomain) { "http --url=https://$NgrokDomain $port" } else { "http $port" }
    Start-Window "ngrok -> voice agent :$port" $root "ngrok $ngrokArgs"
  }
  $publicUrl = $null
  for ($i = 0; $i -lt 30 -and -not $publicUrl; $i++) {
    Start-Sleep -Seconds 1
    $publicUrl = (Get-Tunnels | Where-Object { $_.public_url -like "https://*" } | Select-Object -First 1).public_url
  }
  if (-not $publicUrl) { throw "ngrok didn't report a URL. Check the ngrok window (is your authtoken set?)." }
  $text = [IO.File]::ReadAllText($agentEnv, $utf8)
  if ($text -match '(?m)^PUBLIC_BASE_URL=') { $text = $text -replace '(?m)^PUBLIC_BASE_URL=.*$', "PUBLIC_BASE_URL=$publicUrl" }
  else { $text = $text.TrimEnd() + "`r`nPUBLIC_BASE_URL=$publicUrl`r`n" }
  [IO.File]::WriteAllText($agentEnv, $text, $utf8)
  Write-Host "PUBLIC_BASE_URL=$publicUrl"
}

if (Test-Port $port) {
  Write-Host "The voice agent is already running: restart it (Ctrl+C, then 'uv run bot.py --port $port') so it picks up PUBLIC_BASE_URL."
} else {
  # UTF-8 output: Pipecat's start-up banner crashes a cp1252 console otherwise.
  Start-Window "Voice agent :$port" $root "`$env:PYTHONUTF8 = '1'; uv run bot.py --port $port"
}

Write-Host ""
Write-Host "Voice agent:  http://localhost:$port/health   |   browser test: http://localhost:$port"
Write-Host "DNMS:         restart 'pnpm dev' after changing DNMS .env, then Project -> Voice Agent"
