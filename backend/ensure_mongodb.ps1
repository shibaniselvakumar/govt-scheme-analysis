# Ensures a MongoDB server is listening on localhost:27017 before the Flask
# backend starts. The Windows MongoDB service can stop after a crash (it is
# also not startable without admin rights), which previously left the app
# "stuck" on profile save because every request retried a dead database.
#
# Order of preference:
#   1. Reuse an already-running MongoDB on port 27017.
#   2. Start the Windows MongoDB service.
#   3. Run mongod directly against the project's data snapshot.

$ErrorActionPreference = 'Stop'
$port = 27017

function Test-MongoListening {
    $connection = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    return [bool]$connection
}

function Wait-ForMongo([int]$attempts) {
    for ($i = 0; $i -lt $attempts; $i++) {
        if (Test-MongoListening) { return $true }
        Start-Sleep -Milliseconds 500
    }
    return (Test-MongoListening)
}

if (Test-MongoListening) {
    Write-Host "OK  MongoDB already listening on $port"
    exit 0
}

# 1) Try the installed Windows service first (canonical data directory).
try {
    Start-Service -Name MongoDB -ErrorAction Stop
    if (Wait-ForMongo 20) {
        Write-Host "OK  MongoDB service started"
        exit 0
    }
} catch {
    Write-Host "WARN MongoDB service could not be started: $($_.Exception.Message)"
}

# 2) Fall back to running mongod against the project's data directory.
$root = Split-Path -Parent $PSScriptRoot
$dataDir = Join-Path $root '.mongo\data-main'
if (-not (Test-Path $dataDir)) {
    $dataDir = Join-Path $root '.mongo\data'
}
if (-not (Test-Path $dataDir)) {
    Write-Host "ERROR No MongoDB data directory found under $root\.mongo"
    exit 1
}

$mongod = $null
$command = Get-Command mongod -ErrorAction SilentlyContinue
if ($command -and $command.Source -and (Test-Path $command.Source)) {
    $mongod = $command.Source
}
if (-not $mongod) {
    $installRoot = 'C:\Program Files\MongoDB\Server'
    if (Test-Path $installRoot) {
        $candidates = @(Get-ChildItem $installRoot -Directory |
            Sort-Object Name -Descending |
            ForEach-Object { Join-Path $_.FullName 'bin\mongod.exe' } |
            Where-Object { Test-Path $_ })
        if ($candidates.Count -gt 0) { $mongod = $candidates[0] }
    }
}
if (-not $mongod) {
    Write-Host "ERROR mongod.exe was not found. Install MongoDB or start it manually."
    exit 1
}

$logDir = Join-Path $root '.mongo\log'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$logFile = Join-Path $logDir 'mongod-main.log'

Start-Process -FilePath $mongod -ArgumentList @(
    '--dbpath', $dataDir,
    '--logpath', $logFile,
    '--logappend',
    '--bind_ip', '127.0.0.1',
    '--port', "$port"
) -WindowStyle Hidden

if (Wait-ForMongo 30) {
    Write-Host "OK  MongoDB started from $dataDir"
    exit 0
}

Write-Host "ERROR MongoDB did not start. See $logFile"
exit 1
