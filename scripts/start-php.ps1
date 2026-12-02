param([string]$ListenAddress = '127.0.0.1', [int]$Port = 3000)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$phpExecutable = Join-Path $projectRoot '.runtime/php/php.exe'
if (-not (Test-Path -LiteralPath $phpExecutable)) { $phpExecutable = (Get-Command php -ErrorAction Stop).Source }
if (-not (Test-Path -LiteralPath (Join-Path $projectRoot 'server-php/vendor/autoload.php'))) { throw 'Faltan dependencias PHP. Ejecuta scripts/install-php.ps1 o composer install en server-php.' }
& $phpExecutable -S "${ListenAddress}:$Port" -t (Join-Path $projectRoot 'server-php/public') (Join-Path $projectRoot 'server-php/router.php')
exit $LASTEXITCODE
