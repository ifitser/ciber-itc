<?php
// Diagnóstico de solo lectura: no muestra rutas, credenciales ni contenido de la base.
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
$checks = array('PHP 8.3 o superior' => version_compare(PHP_VERSION, '8.3.0', '>='));
foreach (array('pdo', 'pdo_mysql', 'mbstring', 'fileinfo', 'simplexml', 'dom', 'zlib') as $extension) $checks['Extensión '.$extension] = extension_loaded($extension);
$checks['Dependencias incluidas'] = is_file(__DIR__.'/../vendor/autoload.php');
$checks['Configuración privada creada'] = is_file(__DIR__.'/../.env');
$locked = is_file(__DIR__.'/../INSTALL_LOCK');
echo '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Requisitos CIBER PHP</title><style>body{font:18px system-ui;max-width:760px;margin:40px auto;padding:20px;background:#0f172a;color:#fff}li{padding:8px}.ok{color:#4ade80}.bad{color:#fbbf24}</style><h1>Requisitos del servidor CIBER</h1><ul>';
foreach ($checks as $label => $ok) echo '<li class="'.($ok?'ok':'bad').'">'.htmlspecialchars($label, ENT_QUOTES, 'UTF-8').': '.($ok?'Correcto':'Pendiente').'</li>';
echo '</ul><p>Estado: '.($locked?'instalación bloqueada hasta completar la configuración.':'bloqueo de instalación retirado.').'</p><p>Esta página no comprueba la contraseña MySQL ni crea tablas. Retírala al finalizar la instalación.</p></html>';
