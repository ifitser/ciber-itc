<?php
declare(strict_types=1);
require __DIR__.'/../src/Support.php';
loadEnvironment(getenv('ENV_FILE') ?: __DIR__.'/../.env');
date_default_timezone_set('America/Cancun');
require __DIR__.'/../src/Database.php';
try {
    $command=$argv[1]??'help';
    if ($command==='migrate') { new Database(); echo "Esquema PHP listo.\n"; }
    elseif ($command==='seed') {
        if (getenv('APP_ENV')==='production') throw new RuntimeException('La siembra de demostración está deshabilitada en producción.');
        $db=new Database(); $db->seed(); echo "Datos de demostración insertados sin reemplazar existentes.\n";
    } elseif ($command==='backup') {
        $db=new Database(); if ($db->driver!=='sqlite') throw new RuntimeException('Para MySQL usa un volcado consistente con las herramientas de tu servidor.');
        if (!class_exists('SQLite3')) throw new RuntimeException('El respaldo requiere la extensión sqlite3.');
        $source=getenv('SQLITE_PATH') ?: __DIR__.'/../data/ciber.sqlite';
        $target=$argv[2]??__DIR__.'/../../backups/php-'.date('Ymd-His').'.sqlite';
        if (file_exists($target)) throw new RuntimeException('El destino ya existe; elige otro nombre.');
        if (!is_dir(dirname($target))) mkdir(dirname($target),0700,true);
        $input=new SQLite3($source,SQLITE3_OPEN_READONLY); $output=new SQLite3($target);
        if (!$input->backup($output)) throw new RuntimeException('No se pudo crear el respaldo.');
        $output->close(); $input->close(); echo "Respaldo consistente creado: $target\n";
    } else echo "Uso: php server-php/bin/console.php migrate|seed|backup [archivo.sqlite]\n";
} catch(Throwable $e) { fwrite(STDERR,$e->getMessage()."\n"); exit(1); }
