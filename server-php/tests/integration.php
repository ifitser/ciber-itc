<?php
declare(strict_types=1);
require __DIR__.'/../vendor/autoload.php';
use Shuchkin\SimpleXLSX;
use Shuchkin\SimpleXLSXGen;

$root=dirname(__DIR__); $tmp=sys_get_temp_dir().DIRECTORY_SEPARATOR.'ciber-php-'.bin2hex(random_bytes(6)); mkdir($tmp,0700);
$port=33110; $base='http://127.0.0.1:'.$port; $checks=0;
putenv('DB_DRIVER=sqlite'); putenv('DB_SEED=true'); putenv('APP_ENV=test'); putenv('SQLITE_PATH='.$tmp.'/test.sqlite');
$server=proc_open([PHP_BINARY,'-S','127.0.0.1:'.$port,'-t',$root.'/public',$root.'/router.php'],[0=>['pipe','r'],1=>['file',$tmp.'/server.log','a'],2=>['file',$tmp.'/server.log','a']],$pipes,$root);
function request(string $method,string $path,mixed $body=null,?string $filename=null): array {
    global $base;
    $headers=['Connection: close']; if ($filename!==null) { $headers[]='Content-Type: application/octet-stream'; $headers[]='X-Filename: '.rawurlencode($filename); $content=(string)$body; } else { $headers[]='Content-Type: application/json'; $content=$body===null?'':json_encode($body,JSON_THROW_ON_ERROR); }
    $context=stream_context_create(['http'=>['method'=>$method,'header'=>implode("\r\n",$headers),'content'=>$content,'ignore_errors'=>true,'timeout'=>10]]);
    $raw=@file_get_contents($base.$path,false,$context); $status=0;
    foreach($http_response_header??[] as $header) if (preg_match('#^HTTP/\S+ (\d+)#',$header,$m)) $status=(int)$m[1];
    return ['status'=>$status,'json'=>json_decode($raw?:'',true),'raw'=>$raw?:''];
}
function check(bool $ok,string $name): void { global $checks; $checks++; if (!$ok) throw new RuntimeException('FALLÓ: '.$name); echo "OK $name\n"; }
function get(string $p): array { return request('GET',$p)['json']??[]; }
try {
    for($i=0;$i<100;$i++) { if (request('GET','/api/health')['status']===200) break; usleep(100000); }
    check(str_starts_with(get('/api/health')['runtime']??'','PHP'),'servidor exclusivamente PHP');
    check(request('GET','/')['status']===200,'panel servido por PHP');
    check(request('GET','/../.env')['status']===404,'archivos privados inaccesibles');
    check(count(get('/api/laboratorios')['data'])===6,'seis laboratorios');
    check(count(get('/api/horarios')['data'])===68,'horarios migrados');
    check(count(get('/api/auth/students')['data'])===8,'alumnos migrados');
    check(count(get('/api/horarios/meta/profesores')['data'])===10,'docentes migrados');
    check(count(array_filter(get('/api/computers')['data'],fn($p)=>$p['conectado']))===0,'equipos no conectados fuera de línea');
    $mac='00:1A:2B:01:01:01';
    $handshake=request('POST','/api/client/handshake',['mac_address'=>$mac,'hostname'=>'Prueba PHP','lab_id'=>1])['json'];
    check($handshake['success']&&$handshake['locked'],'cliente registrado y bloqueado');
    $credentials=['mac_address'=>$mac,'connection_token'=>$handshake['connection_token']];
    check(get('/api/computers/'.$mac)['data']['conectado'],'presencia real en panel');
    check(request('POST','/api/client/poll',['mac_address'=>$mac,'connection_token'=>'falso'])['status']===401,'token de conexión inválido rechazado');
    check(request('DELETE','/api/computers/'.$mac)['status']===409,'no elimina equipo conectado');
    check(request('POST','/api/sessions/start',['mac_address'=>$mac,'numero_control'=>'99999999'])['status']===404,'alumno desconocido rechazado');
    check(request('PUT','/api/edit/alumnos/21210001',['nombre'=>'Alumno inactivo','carrera'=>'Sistemas','semestre'=>7,'activo'=>0])['status']===200,'editar alumno');
    check(request('POST','/api/sessions/start',['mac_address'=>$mac,'numero_control'=>'21210001'])['status']===403,'alumno inactivo rechazado');
    $started=request('POST','/api/sessions/start',['mac_address'=>$mac,'numero_control'=>'21210002'])['json'];
    check($started['success'],'inicio de sesión PHP');
    $commands=request('POST','/api/client/poll',$credentials)['json']['commands'];
    check(count($commands)===1&&$commands[0]['event']==='lock:set'&&!$commands[0]['data']['locked'],'cliente recibe desbloqueo');
    check(request('POST','/api/client/ack',[...$credentials,'ids'=>array_column($commands,'id')])['status']===200,'acuse de recepción');
    check(count(request('POST','/api/client/poll',$credentials)['json']['commands'])===0,'orden confirmada no se repite');
    $second=request('POST','/api/client/handshake',['mac_address'=>'00:1A:2B:01:01:02','hostname'=>'Segundo'])['json'];
    check(request('POST','/api/sessions/start',['mac_address'=>'00:1A:2B:01:01:02','numero_control'=>'21210002'])['status']===409,'impide alumno simultáneo');
    check(request('POST','/api/computers/'.$mac.'/message',['message'=>'Aviso desde PHP'])['status']===200,'mensajería individual');
    check(request('POST','/api/client/poll',$credentials)['json']['commands'][0]['event']==='client:alert','cliente recibe mensaje');
    check(request('POST','/api/computers/batch/message',['laboratorio_id'=>1,'message'=>'Mensaje al laboratorio'])['json']['count']===2,'mensajería masiva');
    check(request('POST','/api/computers/batch/lock',['laboratorio_id'=>1])['status']===200,'bloqueo masivo');
    check(count(get('/api/sessions/active')['data'])===0,'bloqueo cierra sesiones');
    check(get('/api/auditoria/stats')['stats']['total_sesiones_historicas']===1,'estadísticas históricas');
    check(str_contains(request('GET','/api/auditoria/export/csv')['raw'],'Numero_Control'),'CSV auditoría');
    $schedule=['laboratorio_id'=>1,'profesor_id'=>5,'materia_id'=>3,'dia_semana'=>6,'hora_inicio'=>'14:00','hora_fin'=>'16:00','grupo'=>'PHP'];
    $created=request('POST','/api/horarios',$schedule)['json']; check($created['success'],'crear horario');
    check(request('PUT','/api/edit/horarios/'.$created['id'],[...$schedule,'grupo'=>'PHP-EDIT'])['status']===200,'editar horario');
    check(request('POST','/api/horarios',$schedule)['status']===409,'traslape rechazado');
    check(request('POST','/api/horarios',[...$schedule,'dia_semana'=>9])['status']===400,'día inválido rechazado');
    $att=['horario_id'=>$created['id'],'profesor_id'=>5,'fecha'=>'2026-12-05','estado'=>'PRESENTE','observaciones'=>'Desde calendario PHP','origen_registro'=>'WEB'];
    check(request('POST','/api/asistencias/mark',$att)['status']===200,'registrar asistencia');
    check(request('POST','/api/asistencias/mark',[...$att,'estado'=>'RETARDO'])['status']===200,'corregir asistencia');
    check(get('/api/asistencias/record?horario_id='.$created['id'].'&fecha=2026-12-05')['data']['estado']==='RETARDO','consulta asistencia');
    check(count(get('/api/asistencias/history?fecha_inicio=2026-12-05&fecha_fin=2026-12-05')['data'])===1,'no duplica asistencia');
    check(request('POST','/api/asistencias/mark',[...$att,'fecha'=>'2026-12-02'])['status']===400,'fecha que no corresponde rechazada');
    check(get('/api/asistencias/today?fecha=2026-12-05')['stats']['retardos']===1,'asistencia reflejada en vista diaria');
    check(str_contains(request('GET','/api/auditoria/export/attendance/csv')['raw'],'Asignatura'),'CSV asistencia');
    check(request('PUT','/api/edit/profesores/5',['clave_empleado'=>'DOC-PHP','nombre'=>'Maestro PHP','correo'=>'php@example.com','telefono'=>'00123','activo'=>1])['status']===200,'editar maestro');
    check(request('PUT','/api/edit/materias/3',['clave'=>'MAT-PHP','nombre'=>'Materia PHP','creditos'=>6])['status']===200,'editar materia');
    check(request('PUT','/api/edit/computadoras/1',['nombre_equipo'=>'PHP-PC99','laboratorio_id'=>6])['status']===200,'editar nombre y laboratorio');
    $csv="\xEF\xBB\xBFnumero_control,nombre,carrera,semestre,activo\r\n000001,Alumno CSV,Sistemas,2,1";
    check(request('POST','/api/directory/alumnos/import?preview=1',$csv,'alumnos.csv')['json']['total']===1,'vista previa CSV');
    check(request('POST','/api/directory/alumnos/import',$csv,'alumnos.csv')['json']['inserted']===1,'importar CSV');
    check(request('POST','/api/directory/alumnos/import',$csv,'alumnos.csv')['json']['skipped']===1,'importación omite existentes');
    $bad="numero_control,nombre\n000002,Valido\n000003,";
    check(request('POST','/api/directory/alumnos/import',$bad,'invalido.csv')['status']===422,'rechazo atómico de filas inválidas');
    $xlsx=(string)SimpleXLSXGen::fromArray([['clave_empleado','nombre','correo','telefono'],['DOC-XLSX','Maestro Excel','excel@example.com',SimpleXLSXGen::raw('001234')]]);
    check(request('POST','/api/directory/profesores/import',$xlsx,'maestros.xlsx')['json']['inserted']===1,'importar Excel con PHP');
    foreach(['alumnos','profesores'] as $kind) {
        $export=request('GET','/api/directory/'.$kind.'/export?format=xlsx')['raw']; $book=SimpleXLSX::parseData($export);
        check((bool)$book,'exportar Excel '.$kind);
        check(request('POST','/api/directory/'.$kind.'/import',$export,'export.xlsx')['json']['inserted']===0,'Excel reimportable '.$kind);
    }
    $students=get('/api/auth/students')['data']; check(in_array('000001',array_column($students,'numero_control'),true),'conserva ceros iniciales');
    $image=file_get_contents($root.'/public/assets/lockscreen-default.png');
    check(request('POST','/api/settings/wallpaper',$image,'fondo.png')['json']['success'],'guardar fondo');
    check(request('GET','/api/settings/wallpaper/image')['raw']===$image,'fondo conservado sin modificaciones');
    check(request('POST','/api/settings/wallpaper','falso','falso.png')['status']===400,'rechaza imagen falsa');
    check(request('POST','/api/client/disconnect',$credentials)['status']===200,'desconexión explícita');
    check(!get('/api/computers/'.$mac)['data']['conectado'],'equipo aparece desconectado');
    check(request('POST','/api/computers/'.$mac.'/unlock')['status']===409,'no ordena desbloqueo a ausente');
    check(request('DELETE','/api/computers/'.$mac)['status']===200,'eliminar equipo desconectado');
    check(count(get('/api/auditoria/sessions')['data'])===1,'baja conserva auditoría');
    check(request('POST','/api/client/handshake',['mac_address'=>$mac])['status']===403,'no resucita equipo eliminado');
    check(request('GET','/api/events?after=0')['json']['events']!==[],'eventos del panel servidos por PHP');
    echo "\n$checks comprobaciones aprobadas.\n";
} catch(Throwable $e) { fwrite(STDERR,$e->getMessage()."\n".file_get_contents($tmp.'/server.log')); $failed=true; }
finally {
    if (is_resource($server)) { proc_terminate($server); proc_close($server); }
    foreach(glob($tmp.'/*') as $file) unlink($file); rmdir($tmp);
}
exit(isset($failed)?1:0);
