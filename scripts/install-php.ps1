$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$runtimeDirectory = Join-Path $projectRoot '.runtime'
$phpDirectory = Join-Path $runtimeDirectory 'php'
$phpExecutable = Join-Path $phpDirectory 'php.exe'
New-Item -ItemType Directory -Force -Path $runtimeDirectory | Out-Null
if (-not (Test-Path -LiteralPath $phpExecutable)) {
    $releases = Invoke-RestMethod 'https://windows.php.net/downloads/releases/releases.json'
    $build = $releases.'8.4'.'nts-vs17-x64'.zip
    $archive = Join-Path $runtimeDirectory 'php.zip'
    Invoke-WebRequest ('https://windows.php.net/downloads/releases/' + $build.path) -OutFile $archive
    if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLower() -ne $build.sha256) { throw 'La verificación SHA-256 de PHP falló.' }
    Expand-Archive -LiteralPath $archive -DestinationPath $phpDirectory -Force
    @'
[PHP]
extension_dir="ext"
extension=pdo_sqlite
extension=sqlite3
extension=pdo_mysql
extension=mbstring
extension=fileinfo
extension=openssl
extension=curl
date.timezone=America/Cancun
memory_limit=256M
display_errors=Off
log_errors=On
'@ | Set-Content -LiteralPath (Join-Path $phpDirectory 'php.ini')
}
$composer = Join-Path $runtimeDirectory 'composer.phar'
if (-not (Test-Path -LiteralPath $composer)) { Invoke-WebRequest 'https://getcomposer.org/composer-stable.phar' -OutFile $composer }
Push-Location (Join-Path $projectRoot 'server-php')
try { & $phpExecutable $composer install --no-interaction --prefer-source; if ($LASTEXITCODE -ne 0) { throw 'Composer no pudo instalar las dependencias.' } }
finally { Pop-Location }
