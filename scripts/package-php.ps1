$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$phpExecutable = Join-Path $projectRoot '.runtime/php/php.exe'
if (-not (Test-Path -LiteralPath $phpExecutable)) { $phpExecutable = (Get-Command php -ErrorAction Stop).Source }
$stageDirectory = & $phpExecutable (Join-Path $PSScriptRoot 'package-php.php')
if ($LASTEXITCODE -ne 0) { throw 'No se pudo preparar el paquete.' }
$stageDirectory = [System.IO.Path]::GetFullPath(($stageDirectory | Select-Object -Last 1))
$archive = $stageDirectory + '.zip'
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory($stageDirectory, $archive, [System.IO.Compression.CompressionLevel]::Optimal, $true)
Write-Output $archive
Get-FileHash -LiteralPath $archive -Algorithm SHA256
