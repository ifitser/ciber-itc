<?php
declare(strict_types=1);
date_default_timezone_set('America/Cancun');
$root=dirname(__DIR__); $source=$root.'/server-php';
$name='CIBER-PHP-'.date('Ymd-His'); $stage=$root.'/dist/'.$name;
if (file_exists($stage)) throw new RuntimeException('El paquete ya existe. Espera un segundo y vuelve a ejecutar.');
if (!is_file($source.'/vendor/autoload.php')) throw new RuntimeException('Faltan las dependencias PHP.');
function copyRelease(string $source,string $target): void {
    if (is_dir($source)) {
        if (!is_dir($target)) mkdir($target,0700,true);
        foreach (new DirectoryIterator($source) as $item) {
            if ($item->isDot() || in_array($item->getFilename(),['.git','.github','tests','test','examples','.env'],true) || $item->isLink()) continue;
            copyRelease($item->getPathname(),$target.'/'.$item->getFilename());
        }
    } else { if (!is_dir(dirname($target))) mkdir(dirname($target),0700,true); if (!copy($source,$target)) throw new RuntimeException('No se pudo copiar un archivo.'); }
}
$app=$stage.'/SUBIR_AL_SERVIDOR/ciber';
mkdir($app.'/data',0700,true);
foreach (['src','public','resources','vendor','bin','composer.json','composer.lock','README.md'] as $part) copyRelease($source.'/'.$part,$app.'/'.$part);
file_put_contents($app.'/data/.gitkeep','');
file_put_contents($app.'/INSTALL_LOCK',"Instalación cerrada. No retirar hasta configurar MySQL y acordar el acceso administrativo.\n");
file_put_contents($app.'/.env.production.example',"APP_ENV=production\nDB_DRIVER=mysql\nDB_SEED=false\nDB_HOST=localhost\nDB_PORT=3306\nDB_NAME=CAMBIAR_NOMBRE_BASE\nDB_USER=CAMBIAR_USUARIO\nDB_PASSWORD=CAMBIAR_CONTRASENA\n");
file_put_contents($app.'/.htaccess',"# Protección adicional si se coloca por error en una carpeta pública.\nRequire all denied\n");
file_put_contents($app.'/public/.htaccess',"Require all granted\nDirectoryIndex index.html\n".file_get_contents($app.'/public/.htaccess'));
// La página inicial sigue bloqueada: no se publica un panel sin terminar la configuración.
$index=$app.'/public/index.html';
rename($index,$app.'/public/panel.html');
file_put_contents($index,<<<'HTML'
<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>CIBER — Instalación pendiente</title><body style="font:20px system-ui;max-width:800px;margin:60px auto;padding:20px"><h1>Instalación pendiente</h1><p>El paquete está preparado para configurar el servidor. Consulta LEEME_ANTES_DE_SUBIR.txt. No habilites el panel hasta finalizar la configuración y el control de acceso.</p></body></html>
HTML);
$private=$stage.'/DATOS_PRIVADOS_NO_SUBIR'; mkdir($private,0700,true);
$live=$source.'/data/ciber.sqlite';
if (!is_file($live)) throw new RuntimeException('No se encontró la base actual.');
$input=new SQLite3($live,SQLITE3_OPEN_READONLY); $output=new SQLite3($private.'/ciber-respaldo.sqlite');
if (!$input->backup($output)) throw new RuntimeException('Falló el respaldo consistente.'); $output->close(); $input->close();
$db=new PDO('sqlite:'.$private.'/ciber-respaldo.sqlite'); $db->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE,PDO::FETCH_ASSOC);
$tables=['laboratorios','computadoras','alumnos','profesores','materias','horarios','sesiones_uso','asistencias','logs_auditoria','app_settings'];
$counts=[]; $sql="-- DATOS PRIVADOS. Importar únicamente en una base NUEVA y VACÍA.\n-- No publicar este archivo ni subirlo a la carpeta web.\nSET NAMES utf8mb4;\nSET time_zone = '+00:00';\nSTART TRANSACTION;\n";
foreach ($tables as $table) {
    $rows=$db->query('SELECT * FROM '.$table)->fetchAll(); $counts[$table]=count($rows);
    foreach ($rows as $row) {
        $values=[];
        foreach ($row as $column=>$value) {
            if ($table==='computadoras'&&$column==='estado') $value='DESCONECTADA';
            if ($value!==null && (in_array($column,['created_at','deleted_at','ultimo_ping'],true) || ($table==='sesiones_uso'&&in_array($column,['hora_inicio','hora_fin'],true)))) {
                $value=(new DateTimeImmutable((string)$value,new DateTimeZone('UTC')))->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
            }
            $values[]=$value===null?'NULL':(is_int($value)||is_float($value)?(string)$value:((string)$value===''?"''":'CONVERT(0x'.bin2hex((string)$value).' USING utf8mb4)'));
        }
        $sql.='INSERT INTO `'.$table.'` (`'.implode('`,`',array_keys($row)).'`) VALUES ('.implode(',',$values).");\n";
    }
}
$sql.="COMMIT;\n";
copy($source.'/resources/mysql.sql',$private.'/01-estructura-mysql.sql');
file_put_contents($private.'/02-datos-mysql.sql',$sql);
file_put_contents($private.'/resumen.json',json_encode(['generado'=>date(DATE_ATOM),'tablas'=>$counts,'nota'=>'No incluye conexiones, tokens ni órdenes de clientes. SQL preparado, pendiente de probar contra MySQL real.'],JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE));
$guide=<<<'TEXT'
PAQUETE CIBER PHP — LEER ANTES DE SUBIR

Este paquete se prepara localmente. Todavía NO está configurado ni publicado en el servidor escolar.

1. SUBIR_AL_SERVIDOR/ciber contiene el servidor PHP y vendor listo; no requiere Composer en el servidor.
2. DATOS_PRIVADOS_NO_SUBIR contiene el respaldo SQLite y los SQL de los datos actuales. NO subir esa carpeta ni este ZIP completo a la web.
3. El servidor necesita PHP 8.3+, PDO MySQL, mbstring, fileinfo, SimpleXML, DOM y zlib; una base MySQL y usuario ya creados.
4. La raíz del sitio debe ser ciber/public. src, vendor, resources, bin, data y .env deben quedar fuera de la raíz pública. La carpeta ciber lleva un .htaccess que deniega acceso como protección adicional: no lo retires para exponer toda la carpeta. No funciona igual en Nginx: ahí debe respetarse estrictamente el directorio público.
5. No subir encima de archivos existentes. Crear una carpeta nueva y guardar antes un respaldo de lo que ya tiene el servidor.
6. Copiar .env.production.example a .env y completar la base, usuario y contraseña del servidor. No usar la configuración local ni enviar contraseñas por el chat.
7. Si hay acceso a phpMyAdmin u otra herramienta, importar 01-estructura-mysql.sql y después 02-datos-mysql.sql dentro de una base NUEVA y VACÍA. No utilizar los SQL sobre datos existentes. El SQL está preparado, pero requiere validación contra el MySQL real del servidor; este paquete se probó con SQLite.
8. public/requisitos.php es un diagnóstico de solo lectura: revisa PHP/extensiones/configuración sin mostrar credenciales ni crear tablas. Hay que retirarlo al finalizar.
9. INSTALL_LOCK bloquea toda la API y la página inicial es de instalación pendiente. Para habilitar, después de configurar y verificar los accesos, quitar INSTALL_LOCK, retirar el index.html de instalación y renombrar panel.html a index.html. No habilitar el panel al público antes de completar la autenticación administrativa pendiente.
10. Después comprobar /api/health y los datos importados. El primer acceso a la API crea las tablas de comunicación PHP; se necesitan los permisos de creación/migración correspondientes.
11. Las rutas del panel están preparadas para la RAÍZ del sitio. Si el sistema se abrirá en una subcarpeta, por ejemplo /ciber/, hay que ajustar las rutas antes de habilitarlo. Lo haremos cuando sepamos la ruta remota y la URL.
12. Las PCs deben usar el cliente Electron actualizado y la URL HTTPS real del servidor. No subir node_modules, Electron ni .runtime al servidor PHP.

ANTES DE SUBIR JUNTOS NECESITAMOS:
- Ruta remota visible en FileZilla.
- URL con la que se abrirá el sistema.
- Confirmación de la versión PHP y existencia de la base MySQL.
- Saber si se puede colocar la carpeta privada fuera de la raíz web o si el administrador puede configurar el document root.

No se incluyeron contraseñas reales, archivos .env activos, tokens de conexión, registros de ejecución ni bases de datos dentro de SUBIR_AL_SERVIDOR.
La autenticación administrativa, pruebas de carga y validación de MySQL real continúan pendientes. Este ZIP es un paquete de preparación, no una certificación de producción.
TEXT;
file_put_contents($stage.'/LEEME_ANTES_DE_SUBIR.txt',$guide);
$manifest=[];
$iterator=new RecursiveIteratorIterator(new RecursiveDirectoryIterator($stage,FilesystemIterator::SKIP_DOTS));
foreach($iterator as $item) if ($item->isFile()) $manifest[str_replace('\\','/',substr($item->getPathname(),strlen($stage)+1))]=hash_file('sha256',$item->getPathname());
ksort($manifest); file_put_contents($stage.'/MANIFIESTO_SHA256.json',json_encode($manifest,JSON_PRETTY_PRINT|JSON_UNESCAPED_SLASHES));
echo $stage;
