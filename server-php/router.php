<?php
declare(strict_types=1);
$path=rawurldecode(parse_url($_SERVER['REQUEST_URI'],PHP_URL_PATH));
if (str_starts_with($path,'/api/')) { require __DIR__.'/public/index.php'; return; }
$public=realpath(__DIR__.'/public');
$file=realpath($public.($path==='/'?'/index.html':$path));
if (!$file||!str_starts_with($file,$public.DIRECTORY_SEPARATOR)||!is_file($file)||str_ends_with($file,'.php')) { http_response_code(404); echo 'No encontrado'; return; }
$type=['html'=>'text/html; charset=utf-8','js'=>'application/javascript; charset=utf-8','css'=>'text/css; charset=utf-8','png'=>'image/png','jpg'=>'image/jpeg','svg'=>'image/svg+xml','ico'=>'image/x-icon','woff2'=>'font/woff2'][strtolower(pathinfo($file,PATHINFO_EXTENSION))]??'application/octet-stream';
header('Content-Type: '.$type); header('X-Content-Type-Options: nosniff'); readfile($file);
