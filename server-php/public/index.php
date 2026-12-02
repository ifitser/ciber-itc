<?php
declare(strict_types=1);
// Los paquetes de despliegue permanecen cerrados hasta terminar su configuración.
if (is_file(__DIR__.'/../INSTALL_LOCK')) {
    http_response_code(503);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo '{"success":false,"message":"Instalación pendiente de configurar. Consulta la guía del paquete."}';
    exit;
}
require __DIR__.'/../src/Support.php';
loadEnvironment(getenv('ENV_FILE') ?: __DIR__.'/../.env');
date_default_timezone_set('America/Cancun');
require __DIR__.'/../vendor/autoload.php';
require __DIR__.'/../src/Database.php';
require __DIR__.'/../src/Application.php';
require __DIR__.'/../src/Files.php';
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, X-Filename');
if ($_SERVER['REQUEST_METHOD']==='OPTIONS') { http_response_code(204); exit; }
try {
    if ((int)($_SERVER['CONTENT_LENGTH']??0)>5*1024*1024) abortRequest('El archivo supera 5 MB.',413);
    $raw=file_get_contents('php://input',false,null,0,5*1024*1024+1); if (strlen($raw)>5*1024*1024) abortRequest('El archivo supera 5 MB.',413);
    $body=[]; if (str_contains($_SERVER['CONTENT_TYPE']??'','application/json')&&$raw!=='') { $body=json_decode($raw,true,32,JSON_THROW_ON_ERROR); if (!is_array($body)||array_is_list($body)&&$body!==[]) abortRequest('El cuerpo debe ser un objeto JSON.'); }
    $path=rawurldecode(parse_url($_SERVER['REQUEST_URI'],PHP_URL_PATH)); $method=$_SERVER['REQUEST_METHOD'];
    $db=new Database(); $app=new Application($db); $files=new Files($app);
    if (preg_match('#^/api/directory/(alumnos|profesores)/(import|export)$#',$path,$m)) output($files->directory($method,$m[1],$m[2],$_GET,$raw));
    if (preg_match('#^/api/settings/wallpaper(?:/(image))?$#',$path,$m)) { if (!in_array($method,['GET','POST'],true)) abortRequest('Método no permitido.',405); output($files->wallpaper($method,$m[1]??'',$raw)); }
    if ($method==='GET'&&preg_match('#^/api/auditoria/export/(?:attendance/)?csv$#',$path)) $files->audit($path,$_GET);
    output($app->route($method,$path,$body,$_GET));
} catch(HttpError $e) { output(['success'=>false,'message'=>$e->getMessage(),...$e->details],$e->status); }
catch(JsonException $e) { output(['success'=>false,'message'=>'JSON inválido.'],400); }
catch(PDOException $e) {
    error_log((string)$e);
    $duplicate=str_contains($e->getMessage(),'UNIQUE')||str_contains($e->getMessage(),'Duplicate entry');
    $reference=str_contains($e->getMessage(),'FOREIGN KEY')||str_contains($e->getMessage(),'foreign key');
    output(['success'=>false,'message'=>$duplicate?'La clave ya pertenece a otro registro.':($reference?'El registro está relacionado con otros datos; conserva su historial.':'No se pudo completar la operación de base de datos.')],$duplicate||$reference?409:500);
} catch(Throwable $e) { error_log((string)$e); output(['success'=>false,'message'=>'No se pudo completar la operación. Consulta el registro del servidor.'],500); }
