$ErrorActionPreference = 'Stop'
function Test-Ollama {
  try {
    $null = Invoke-RestMethod 'http://127.0.0.1:11434/api/tags' -TimeoutSec 2
    return $true
  } catch { return $false }
}
if (Test-Ollama) { Write-Host '[OK] Ollama disponible.'; exit 0 }
$ollamaExe = Join-Path $env:LOCALAPPDATA 'Programs\Ollama\ollama.exe'
if (-not (Test-Path -LiteralPath $ollamaExe)) {
  Write-Host '[ERROR] No se encuentra Ollama. Instálalo antes de iniciar EMMA.'
  exit 1
}
Write-Host 'Iniciando Ollama local...'
Start-Process -FilePath $ollamaExe -ArgumentList "serve" -WindowStyle Hidden
for ($attempt = 0; $attempt -lt 15; $attempt++) {
  if (Test-Ollama) { Write-Host '[OK] Ollama disponible.'; exit 0 }
  Start-Sleep -Seconds 2
}
Write-Host '[ERROR] Ollama no respondió. Abrí Ollama y volvé a iniciar EMMA.'
exit 1
