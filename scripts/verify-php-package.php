<?php
declare(strict_types=1);
$stage=$argv[1]??'';
if (!is_dir($stage)) throw new RuntimeException('Indica la carpeta del paquete.');
$manifest=json_decode(file_get_contents($stage.'/MANIFIESTO_SHA256.json'),true,512,JSON_THROW_ON_ERROR);
foreach($manifest as $relative=>$hash) {
    if (!hash_equals($hash,hash_file('sha256',$stage.'/'.$relative))) throw new RuntimeException('Hash incorrecto: '.$relative);
    if (str_starts_with($relative,'SUBIR_AL_SERVIDOR/') && (basename($relative)==='.env' || preg_match('#(^|/)(\.git|node_modules|\.runtime)(/|$)#',$relative) || preg_match('/\.(sqlite|log)$/',$relative))) throw new RuntimeException('Archivo privado o de desarrollo dentro de los archivos para subir: '.$relative);
}
$app=$stage.'/SUBIR_AL_SERVIDOR/ciber';
require $app.'/vendor/autoload.php';
if (!class_exists('Shuchkin\SimpleXLSX')||!class_exists('Shuchkin\SimpleXLSXGen')) throw new RuntimeException('Las dependencias no cargan.');
$summary=json_decode(file_get_contents($stage.'/DATOS_PRIVADOS_NO_SUBIR/resumen.json'),true,512,JSON_THROW_ON_ERROR);
$db=new PDO('sqlite:'.$stage.'/DATOS_PRIVADOS_NO_SUBIR/ciber-respaldo.sqlite');
if ($db->query('PRAGMA integrity_check')->fetchColumn()!=='ok') throw new RuntimeException('Respaldo SQLite dañado.');
foreach($summary['tablas'] as $table=>$count) if ((int)$db->query('SELECT COUNT(*) FROM '.$table)->fetchColumn()!==$count) throw new RuntimeException('Recuento incorrecto: '.$table);
$tmp=sys_get_temp_dir().'/ciber-package-'.bin2hex(random_bytes(6)); mkdir($tmp,0700);
$router=$tmp.'/router.php';
file_put_contents($router,'<?php if (str_starts_with($_SERVER["REQUEST_URI"],"/api/")) { require '.var_export($app.'/public/index.php',true).'; return; } return false;');
$server=proc_open([PHP_BINARY,'-S','127.0.0.1:33112','-t',$app.'/public',$router],[0=>['pipe','r'],1=>['file',$tmp.'/test.log','a'],2=>['file',$tmp.'/test.log','a']],$pipes);
try {
    $context=stream_context_create(['http'=>['ignore_errors'=>true,'timeout'=>2]]);
    for($i=0;$i<50;$i++) { $health=@file_get_contents('http://127.0.0.1:33112/api/health',false,$context); if ($health!==false) break; usleep(100000); }
    if (!str_contains($http_response_header[0]??'','503')||!str_contains($health?:'','Instalación pendiente')) throw new RuntimeException('La API del paquete no quedó bloqueada.');
    $home=file_get_contents('http://127.0.0.1:33112/',false,$context);
    if (!str_contains($home,'Instalación pendiente')) throw new RuntimeException('No se muestra la página de instalación.');
    $requirements=file_get_contents('http://127.0.0.1:33112/requisitos.php',false,$context);
    if (!str_contains($requirements,'Requisitos del servidor CIBER')) throw new RuntimeException('No funciona el diagnóstico.');
    if (count(glob($app.'/data/*'))!==0) throw new RuntimeException('Se creó una base dentro del paquete para subir.');
    echo count($manifest)." archivos verificados; dependencias cargadas; respaldo íntegro; recuentos correctos; API bloqueada; diagnóstico listo.\n";
} finally {
    proc_terminate($server); proc_close($server);
    foreach(glob($tmp.'/*') as $file) unlink($file); rmdir($tmp);
}
