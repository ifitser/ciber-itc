<?php
declare(strict_types=1);
final class Application {
    public function __construct(public Database $db) {}
    public function event(string $name,array $data=[]): void { $this->db->insert('transport_events',['event_name'=>$name,'target'=>'admins','payload'=>json_encode($data,JSON_THROW_ON_ERROR),'created_at'=>time()]); }
    public function online(string $mac): bool { return (bool)$this->db->one('SELECT mac FROM client_connections WHERE mac=? AND connected=1 AND last_seen>=?',[$mac,time()-15]); }
    public function command(string $mac,string $name,array $data): void {
        if (!$this->online($mac)) abortRequest('El cliente está desconectado.',409);
        if ($name==='lock:set') $this->db->run("UPDATE client_commands SET acknowledged=1 WHERE mac=? AND event_name='lock:set'",[$mac]);
        $this->db->insert('client_commands',['mac'=>$mac,'event_name'=>$name,'payload'=>json_encode($data,JSON_THROW_ON_ERROR),'created_at'=>time()]);
    }
    public function sweep(): void {
        foreach($this->db->all('SELECT mac FROM client_connections WHERE connected=1 AND last_seen<?',[time()-15]) as $c) {
            if ($this->db->run('UPDATE client_connections SET connected=0 WHERE mac=? AND last_seen<?',[$c['mac'],time()-15])) {
                $this->db->update('computadoras',['estado'=>'DESCONECTADA'],'mac_address',$c['mac']); $this->event('pc:disconnected',['mac_address'=>$c['mac']]);
            }
        }
        // Retención acotada de notificaciones y órdenes antiguas.
        $this->db->run('DELETE FROM transport_events WHERE created_at<?',[time()-86400]);
        $this->db->run('DELETE FROM client_commands WHERE created_at<?',[time()-86400]);
    }
    public function pc(string $mac,bool $required=true): ?array {
        $lock=$this->db->driver==='mysql'&&$this->db->pdo->inTransaction()?' FOR UPDATE':'';
        $pc=$this->db->one('SELECT * FROM computadoras WHERE mac_address=? AND deleted_at IS NULL'.$lock,[strtoupper(trim($mac))]);
        if (!$pc && $required) abortRequest('Equipo no encontrado.',404); return $pc;
    }
    public function computers(bool $archived=false): array {
        $labs=array_column($this->db->all('SELECT * FROM laboratorios'),null,'id');
        return array_map(function($pc) use($labs) {
            $pc['conectado']=$this->online($pc['mac_address']);
            if (!$pc['conectado']) $pc['estado']='DESCONECTADA';
            $pc['laboratorio_nombre']=$labs[$pc['laboratorio_id']]['nombre'] ?? 'Sin asignar';
            $s=$this->db->one('SELECT * FROM sesiones_uso WHERE computadora_id=? AND hora_fin IS NULL',[$pc['id']]); $pc['sesion_activa']=null;
            if ($s) { $a=$this->db->one('SELECT * FROM alumnos WHERE numero_control=?',[$s['numero_control']]); $pc['sesion_activa']=['session_id'=>(int)$s['id'],'numero_control'=>$s['numero_control'],'alumno_nombre'=>$a['nombre']??'Desconocido','carrera'=>$a['carrera']??'','hora_inicio'=>$this->iso($s['hora_inicio']),'minutos_transcurridos'=>max(0,(int)floor((time()-$this->stamp($s['hora_inicio']))/60))]; }
            return $pc;
        },$this->db->all('SELECT * FROM computadoras'.($archived?'':' WHERE deleted_at IS NULL').' ORDER BY nombre_equipo'));
    }
    public function stamp(?string $value): int { if (!$value) return 0; return strtotime(preg_match('/Z$|[+-]\d\d:\d\d$/',$value)?$value:$value.' UTC') ?: 0; }
    public function iso(?string $value): ?string { return $value ? gmdate('Y-m-d\TH:i:s\Z',$this->stamp($value)) : null; }
    public function schedules(): array {
        $labs=array_column($this->db->all('SELECT * FROM laboratorios'),null,'id'); $teachers=array_column($this->db->all('SELECT * FROM profesores'),null,'id'); $subjects=array_column($this->db->all('SELECT * FROM materias'),null,'id');
        return array_map(fn($h)=>array_merge($h,['laboratorio_nombre'=>$labs[$h['laboratorio_id']]['nombre']??'','profesor_nombre'=>$teachers[$h['profesor_id']]['nombre']??'','profesor_clave'=>$teachers[$h['profesor_id']]['clave_empleado']??'','profesor_correo'=>$teachers[$h['profesor_id']]['correo']??'','materia_nombre'=>$subjects[$h['materia_id']]['nombre']??'','materia_clave'=>$subjects[$h['materia_id']]['clave']??'']),$this->db->all('SELECT * FROM horarios ORDER BY laboratorio_id,dia_semana,hora_inicio'));
    }
    public function reference(string $table,int $id): void { if (!$this->db->one("SELECT id FROM $table WHERE id=?",[$id])) abortRequest('Referencia inválida: '.$table); }
    public function scheduleValues(array $b,?int $exclude=null): array {
        $r=[];
        foreach(['laboratorio_id'=>'laboratorios','profesor_id'=>'profesores','materia_id'=>'materias'] as $key=>$table) { $r[$key]=validInt($b[$key]??null,$key,1,2147483647); $this->reference($table,$r[$key]); }
        $r['dia_semana']=validInt($b['dia_semana']??null,'Día',1,6); $r['grupo']=validText($b['grupo']??'A','Grupo',20);
        foreach(['hora_inicio','hora_fin'] as $key) { $v=$b[$key]??''; if (!is_string($v)||!preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d(?::00)?$/',$v)) abortRequest('Hora inválida.'); $r[$key]=substr($v,0,5).':00'; }
        if ($r['hora_inicio']<'08:00:00'||$r['hora_fin']>'22:00:00'||$r['hora_inicio']>=$r['hora_fin']) abortRequest('Horario fuera del rango 08:00–22:00.');
        foreach($this->db->all('SELECT * FROM horarios'.($this->db->driver==='mysql'?' FOR UPDATE':'')) as $h) {
            if ((int)$h['id']===$exclude||(int)$h['dia_semana']!==$r['dia_semana']||$r['hora_inicio']>=$h['hora_fin']||$r['hora_fin']<=$h['hora_inicio']) continue;
            if ((int)$h['laboratorio_id']===$r['laboratorio_id']) abortRequest('Existe un traslape en este laboratorio.',409);
            if ((int)$h['profesor_id']===$r['profesor_id']) abortRequest('El profesor ya tiene otra clase en ese horario.',409);
        }
        return $r;
    }
    public function directoryValues(string $kind,array $b): array {
        $r=['nombre'=>validText($b['nombre']??null,'Nombre',100)];
        if ($kind==='alumnos') { $r['carrera']=validText($b['carrera']??'','Carrera',100,false); $r['semestre']=validInt($b['semestre']??1,'Semestre',1,20); }
        if ($kind==='profesores') { $r['clave_empleado']=validText($b['clave_empleado']??null,'Clave',20); $r['correo']=validText($b['correo']??'','Correo',100,false); if ($r['correo']&&!filter_var($r['correo'],FILTER_VALIDATE_EMAIL)) abortRequest('Correo inválido.'); $r['telefono']=validText($b['telefono']??'','Teléfono',20,false); }
        if ($kind==='materias') { $r['clave']=validText($b['clave']??null,'Clave',20); $r['creditos']=validInt($b['creditos']??5,'Créditos',1,20); } else $r['activo']=validInt($b['activo']??1,'Activo',0,1);
        return $r;
    }
    public function sessions(): array {
        $pcs=array_column($this->computers(true),null,'id'); $students=array_column($this->db->all('SELECT * FROM alumnos'),null,'numero_control');
        return array_map(function($s) use($pcs,$students) {
            $pc=$pcs[$s['computadora_id']]??[]; $a=$students[$s['numero_control']]??[];
            $minutes=max(0,(int)round((($s['hora_fin']?$this->stamp($s['hora_fin']):time())-$this->stamp($s['hora_inicio']))/60));
            return array_merge($s,['hora_inicio'=>$this->iso($s['hora_inicio']),'hora_fin'=>$this->iso($s['hora_fin']),'duracion_minutos'=>$minutes,'en_curso'=>!$s['hora_fin'],'nombre_equipo'=>$pc['nombre_equipo']??'','mac_address'=>$pc['mac_address']??'','laboratorio_id'=>$pc['laboratorio_id']??null,'laboratorio_nombre'=>$pc['laboratorio_nombre']??'','alumno_nombre'=>$a['nombre']??'','carrera'=>$a['carrera']??'','minutos_transcurridos'=>$minutes]);
        },$this->db->all('SELECT * FROM sesiones_uso ORDER BY hora_inicio DESC'));
    }
    public function closeSessions(int $pc,string $reason): void {
        foreach($this->db->all('SELECT * FROM sesiones_uso WHERE computadora_id=? AND hora_fin IS NULL',[$pc]) as $s) $this->db->update('sesiones_uso',['hora_fin'=>gmdate('Y-m-d H:i:s'),'motivo_fin'=>$reason,'duracion_minutos'=>max(0,(int)round((time()-$this->stamp($s['hora_inicio']))/60))],'id',$s['id']);
    }
    public function validatedStudent(array $b): array {
        $control=validText((string)($b['numero_control']??''),'Número de control',20);
        $lock=$this->db->driver==='mysql'&&$this->db->pdo->inTransaction()?' FOR UPDATE':'';
        $s=$this->db->one('SELECT * FROM alumnos WHERE numero_control=?'.$lock,[$control]); if (!$s) abortRequest('Número de control no registrado.',404); if (!(int)$s['activo']) abortRequest('El alumno está inactivo.',403); return $s;
    }
    public function attendanceHistory(): array {
        $schedules=array_column($this->schedules(),null,'id'); $teachers=array_column($this->db->all('SELECT * FROM profesores'),null,'id');
        return array_map(function($a) use($schedules,$teachers) { $h=$schedules[$a['horario_id']]??[]; $p=$teachers[$a['profesor_id']]??[]; return array_merge($a,['profesor_nombre'=>$p['nombre']??'','profesor_clave'=>$p['clave_empleado']??'','materia_nombre'=>$h['materia_nombre']??'','materia_clave'=>$h['materia_clave']??'','laboratorio_id'=>$h['laboratorio_id']??null,'laboratorio_nombre'=>$h['laboratorio_nombre']??'','hora_inicio'=>$h['hora_inicio']??'','hora_fin'=>$h['hora_fin']??'','grupo'=>$h['grupo']??'']); },$this->db->all('SELECT * FROM asistencias ORDER BY fecha DESC,hora_registro DESC'));
    }
    public function route(string $method,string $path,array $b,array $q): array {
        $this->sweep();
        $parts=explode('/',trim($path,'/')); $a=$parts[1]??''; $sub=$parts[2]??''; $end=$parts[3]??'';
        if ($a==='health' && $method==='GET') return ['status'=>'online','system'=>'CIBER 2.0 PHP','version'=>'3.0.0','runtime'=>'PHP '.PHP_VERSION,'database'=>$this->db->driver,'transport'=>'http-polling','timestamp'=>utcNow()];
        if ($a==='client') return $this->client($method,$sub,$b);
        if ($a==='events' && $method==='GET') {
            $cursor=isset($q['after'])?max(0,(int)$q['after']):(int)($this->db->one('SELECT MAX(id) AS n FROM transport_events')['n']??0);
            $events=$this->db->all('SELECT * FROM transport_events WHERE id>? ORDER BY id LIMIT 200',[$cursor]);
            return ['success'=>true,'cursor'=>$events?(int)end($events)['id']:$cursor,'events'=>array_map(fn($e)=>['id'=>(int)$e['id'],'event'=>$e['event_name'],'data'=>json_decode($e['payload'],true)],$events)];
        }
        if ($a==='laboratorios' && $method==='GET') {
            $pcs=$this->computers(); if ($end==='computers') return ['success'=>true,'data'=>array_values(array_filter($pcs,fn($p)=>(int)$p['laboratorio_id']===(int)$sub))];
            $labs=$this->db->all('SELECT * FROM laboratorios ORDER BY id');
            foreach($labs as &$l) { $list=array_filter($pcs,fn($p)=>(int)$p['laboratorio_id']===(int)$l['id']); $l['total_equipos']=count($list); foreach(['EN_USO'=>'equipos_en_uso','BLOQUEADA'=>'equipos_bloqueadas','DESCONECTADA'=>'equipos_desconectadas'] as $state=>$key) $l[$key]=count(array_filter($list,fn($p)=>$p['estado']===$state)); $l['disponibles']=$l['equipos_bloqueadas']; }
            return ['success'=>true,'data'=>$labs];
        }
        if ($a==='computers') return $this->computerRoute($method,$sub,$end,$b,$q);
        if ($a==='auth') {
            if ($method==='GET'&&$sub==='students') return ['success'=>true,'data'=>$this->db->all('SELECT * FROM alumnos ORDER BY nombre')];
            if ($method==='POST'&&$sub==='students') { $row=$this->directoryValues('alumnos',$b); $row['numero_control']=validText((string)($b['numero_control']??''),'Número de control',20); $this->db->insert('alumnos',$row); $this->event('directory:updated'); return ['success'=>true,'message'=>'Alumno registrado.']; }
            if ($method==='POST'&&$sub==='validate-student') { $student=$this->validatedStudent($b); $active=$this->db->one('SELECT s.*,c.mac_address,c.nombre_equipo FROM sesiones_uso s JOIN computadoras c ON c.id=s.computadora_id WHERE s.numero_control=? AND s.hora_fin IS NULL',[$student['numero_control']]); if ($active&&strtoupper($b['mac_address']??'')!==$active['mac_address']) abortRequest('El alumno ya tiene una sesión abierta.',409); return ['success'=>true,'data'=>$student]; }
        }
        if ($a==='sessions') return $this->sessionRoute($method,$sub,$b);
        if ($a==='horarios') {
            if ($sub==='meta') {
                if (!in_array($end,['profesores','materias'],true)) abortRequest('No encontrado.',404);
                if ($method==='GET') return ['success'=>true,'data'=>$this->db->all("SELECT * FROM $end ORDER BY nombre")];
                if ($method==='POST') { $id=$this->db->insert($end,$this->directoryValues($end,$b)); $this->event('directory:updated'); return ['success'=>true,'id'=>$id,'message'=>'Registro creado.']; }
                if ($method==='DELETE') { $this->db->run("DELETE FROM $end WHERE id=?",[(int)($parts[4]??0)]); $this->event('directory:updated'); return ['success'=>true,'message'=>'Registro eliminado.']; }
            }
            if ($method==='GET'&&$sub==='') return ['success'=>true,'data'=>array_values(array_filter($this->schedules(),fn($h)=>(!isset($q['laboratorio_id'])||(int)$h['laboratorio_id']===(int)$q['laboratorio_id'])&&(!isset($q['dia_semana'])||(int)$h['dia_semana']===(int)$q['dia_semana'])))];
            if ($method==='POST'&&$sub==='') { $id=$this->db->tx(fn()=>$this->db->insert('horarios',$this->scheduleValues($b))); $this->event('schedule:updated',['id'=>$id]); return ['success'=>true,'id'=>$id,'message'=>'Horario creado.']; }
            if ($method==='DELETE') { $this->db->run('DELETE FROM horarios WHERE id=?',[(int)$sub]); $this->event('schedule:updated'); return ['success'=>true,'message'=>'Horario eliminado.']; }
        }
        if ($a==='edit' && $method==='PUT') return $this->edit($sub,$end,$b);
        if ($a==='asistencias') return $this->attendanceRoute($method,$sub,$end,$b,$q);
        if ($a==='auditoria') return $this->auditRoute($sub,$q);
        abortRequest('Ruta no encontrada.',404);
    }
    public function client(string $method,string $action,array $b): array {
        if ($method!=='POST') abortRequest('Método no permitido.',405);
        if ($action==='handshake') {
            $mac=strtoupper(validText($b['mac_address']??null,'MAC',17)); if (!preg_match('/^(?:[A-F0-9]{2}:){5}[A-F0-9]{2}$/',$mac)) abortRequest('MAC inválida.');
            return $this->db->tx(function() use($mac,$b) {
                $pc=$this->db->one('SELECT * FROM computadoras WHERE mac_address=?',[$mac]); if ($pc&&$pc['deleted_at']) abortRequest('Este equipo fue eliminado del inventario.',403);
                if (!$pc) { $lab=validInt($b['lab_id']??1,'Laboratorio',1,2147483647); $this->reference('laboratorios',$lab); $id=$this->db->insert('computadoras',['mac_address'=>$mac,'nombre_equipo'=>validText($b['hostname']??'PC-'.$mac,'Nombre',50),'laboratorio_id'=>$lab,'estado'=>'BLOQUEADA']); $pc=$this->pc($mac); }
                $token=bin2hex(random_bytes(32)); $hash=hash('sha256',$token); $connection=['token_hash'=>$hash,'last_seen'=>time(),'connected'=>1];
                if ($this->db->one('SELECT mac FROM client_connections WHERE mac=?',[$mac])) $this->db->update('client_connections',$connection,'mac',$mac); else $this->db->insert('client_connections',['mac'=>$mac,...$connection]);
                $this->db->run('UPDATE client_commands SET acknowledged=1 WHERE mac=?',[$mac]);
                $active=$this->db->one('SELECT * FROM sesiones_uso WHERE computadora_id=? AND hora_fin IS NULL',[$pc['id']]);
                $state=$active?'EN_USO':'BLOQUEADA';
                $this->db->update('computadoras',['estado'=>$state,'ultimo_ping'=>gmdate('Y-m-d H:i:s'),'ip_local'=>validText($b['ip_local']??'127.0.0.1','IP',45),'sistema_operativo'=>validText($b['sistema_operativo']??'Desconocido','Sistema operativo',50)],'id',$pc['id']);
                $student=$active?$this->db->one('SELECT * FROM alumnos WHERE numero_control=?',[$active['numero_control']]):null;
                $this->event('pc:connected',['mac_address'=>$mac,'nombre_equipo'=>$pc['nombre_equipo'],'laboratorio_id'=>$pc['laboratorio_id'],'estado'=>$state]);
                return ['success'=>true,'connection_token'=>$token,'mac_address'=>$mac,'locked'=>!$active,'pc_name'=>$pc['nombre_equipo'],'laboratorio_id'=>(int)$pc['laboratorio_id'],'active_session'=>$active?['session_id'=>(int)$active['id'],'student'=>$student,'start_time'=>$this->iso($active['hora_inicio'])]:null];
            });
        }
        $mac=strtoupper((string)($b['mac_address']??'')); $row=$this->db->one('SELECT * FROM client_connections WHERE mac=?',[$mac]);
        $token=$b['connection_token']??'';
        if (!$row||!is_string($token)||!hash_equals($row['token_hash'],hash('sha256',$token))) abortRequest('Conexión reemplazada o no autorizada.',401);
        if ($action==='disconnect') { $this->db->update('client_connections',['connected'=>0],'mac',$mac); $this->db->update('computadoras',['estado'=>'DESCONECTADA'],'mac_address',$mac); $this->event('pc:disconnected',['mac_address'=>$mac]); return ['success'=>true]; }
        if (!in_array($action,['poll','ack'],true)) abortRequest('No encontrado.',404);
        $pc=$this->pc($mac); if (!(int)$row['connected']||(int)$row['last_seen']<time()-15) abortRequest('Conexión caducada.',409);
        $this->db->update('client_connections',['last_seen'=>time()],'mac',$mac);
        $this->db->update('computadoras',['ultimo_ping'=>gmdate('Y-m-d H:i:s')],'id',$pc['id']);
        if ($action==='ack') { foreach(array_slice($b['ids']??[],0,100) as $id) $this->db->run('UPDATE client_commands SET acknowledged=1 WHERE mac=? AND id=?',[$mac,(int)$id]); return ['success'=>true]; }
        return ['success'=>true,'commands'=>array_map(fn($c)=>['id'=>(int)$c['id'],'event'=>$c['event_name'],'data'=>json_decode($c['payload'],true)],$this->db->all('SELECT * FROM client_commands WHERE mac=? AND acknowledged=0 AND created_at>=? ORDER BY id LIMIT 100',[$mac,time()-30]))];
    }
    public function computerRoute(string $method,string $sub,string $end,array $b,array $q): array {
        if ($method==='GET'&&$sub==='') return ['success'=>true,'data'=>array_values(array_filter($this->computers(),fn($p)=>(empty($q['lab_id'])||(int)$p['laboratorio_id']===(int)$q['lab_id'])&&(empty($q['estado'])||$p['estado']===$q['estado'])))];
        if ($method==='POST'&&$sub==='register') {
            $mac=strtoupper(validText($b['mac_address']??null,'MAC',17)); if (!preg_match('/^(?:[A-F0-9]{2}:){5}[A-F0-9]{2}$/',$mac)) abortRequest('MAC inválida.');
            $existing=$this->db->one('SELECT * FROM computadoras WHERE mac_address=?',[$mac]);
            if ($existing&&$existing['deleted_at']) abortRequest('Este equipo fue eliminado.',409);
            if (!$existing) { $lab=validInt($b['laboratorio_id']??1,'Laboratorio',1,2147483647); $this->reference('laboratorios',$lab); $this->db->insert('computadoras',['mac_address'=>$mac,'nombre_equipo'=>validText($b['nombre_equipo']??'PC-'.$mac,'Nombre',50),'laboratorio_id'=>$lab,'ip_local'=>$b['ip_local']??'127.0.0.1','sistema_operativo'=>$b['sistema_operativo']??'Desconocido','estado'=>'DESCONECTADA']); }
            $this->event('pc:status_change'); return ['success'=>true,'data'=>$this->pc($mac),'message'=>'Equipo registrado.'];
        }
        if ($method==='POST'&&$sub==='batch') {
            $list=array_values(array_filter($this->computers(),fn($p)=>empty($b['laboratorio_id'])||(int)$p['laboratorio_id']===(int)$b['laboratorio_id']));
            if (!$list) abortRequest('No hay equipos en este laboratorio.',404);
            if ($end==='message') { $message=validText($b['message']??null,'Mensaje',2000); $count=0; foreach($list as $p) if ($p['conectado']) { $this->command($p['mac_address'],'client:alert',['message'=>$message,'timestamp'=>utcNow()]); $count++; } return ['success'=>true,'count'=>$count,'message'=>"Mensaje enviado a $count equipos conectados."]; }
            if ($end==='lock') { $this->db->tx(function() use($list) { foreach($list as $p) $this->lock($p,'CIERRE_MASIVO'); }); $this->event('pc:status_change'); return ['success'=>true,'count'=>count($list),'message'=>'Equipos bloqueados; los desconectados permanecen fuera de línea.']; }
        }
        $pc=$this->pc($sub);
        if ($method==='GET') return ['success'=>true,'data'=>array_values(array_filter($this->computers(),fn($p)=>$p['id']===$pc['id']))[0]];
        if ($method==='DELETE') {
            $this->db->tx(function() use($pc) { if ($this->online($pc['mac_address'])) abortRequest('Cierra el cliente antes de eliminar el equipo.',409); if ($this->db->one('SELECT id FROM sesiones_uso WHERE computadora_id=? AND hora_fin IS NULL',[$pc['id']])) abortRequest('El equipo tiene una sesión abierta.',409); $this->db->update('computadoras',['deleted_at'=>gmdate('Y-m-d H:i:s'),'estado'=>'DESCONECTADA'],'id',$pc['id']); });
            $this->event('pc:status_change'); return ['success'=>true,'message'=>'Equipo eliminado del inventario; historial conservado.'];
        }
        if ($method==='POST'&&$end==='lock') { $this->db->tx(fn()=>$this->lock($pc,'ADMIN_FORZADO')); $this->event('pc:status_change'); return ['success'=>true,'message'=>'Orden de bloqueo enviada.']; }
        if ($method==='POST'&&$end==='unlock') { $this->db->tx(function() use($pc) { $this->command($pc['mac_address'],'lock:set',['locked'=>false,'reason'=>'ADMIN_OVERRIDE']); $this->db->update('computadoras',['estado'=>'EN_USO'],'id',$pc['id']); }); $this->event('pc:status_change'); return ['success'=>true,'message'=>'Orden de desbloqueo enviada.']; }
        if ($method==='POST'&&$end==='message') { $this->command($pc['mac_address'],'client:alert',['message'=>validText($b['message']??null,'Mensaje',2000),'timestamp'=>utcNow()]); return ['success'=>true,'message'=>'Mensaje enviado.']; }
        abortRequest('Ruta no encontrada.',404);
    }
    public function lock(array $pc,string $reason): void { $this->closeSessions((int)$pc['id'],$reason); $online=$this->online($pc['mac_address']); $this->db->update('computadoras',['estado'=>$online?'BLOQUEADA':'DESCONECTADA'],'id',$pc['id']); if ($online) $this->command($pc['mac_address'],'lock:set',['locked'=>true,'reason'=>$reason]); }
    public function sessionRoute(string $method,string $action,array $b): array {
        if ($method==='GET'&&$action==='active') return ['success'=>true,'data'=>array_values(array_filter($this->sessions(),fn($s)=>$s['en_curso']))];
        if ($method==='POST'&&$action==='start') {
            $result=$this->db->tx(function() use($b) {
                $s=$this->validatedStudent($b); $pc=$this->pc((string)($b['mac_address']??'')); if (!$this->online($pc['mac_address'])) abortRequest('El cliente está desconectado.',409);
                if ($this->db->one('SELECT id FROM sesiones_uso WHERE numero_control=? AND hora_fin IS NULL',[$s['numero_control']])) abortRequest('El alumno ya tiene una sesión abierta.',409);
                if ($this->db->one('SELECT id FROM sesiones_uso WHERE computadora_id=? AND hora_fin IS NULL',[$pc['id']])) abortRequest('El equipo ya tiene una sesión abierta.',409);
                $id=$this->db->insert('sesiones_uso',['computadora_id'=>$pc['id'],'numero_control'=>$s['numero_control'],'hora_inicio'=>gmdate('Y-m-d H:i:s')]);
                $this->db->update('computadoras',['estado'=>'EN_USO'],'id',$pc['id']);
                $this->command($pc['mac_address'],'lock:set',['locked'=>false,'session_id'=>$id,'student'=>$s,'start_time'=>utcNow()]); return ['session_id'=>$id,'student'=>$s];
            }); $this->event('pc:status_change'); return ['success'=>true,'message'=>'Sesión iniciada.',...$result];
        }
        if ($method==='POST'&&$action==='end') {
            $this->db->tx(function() use($b) {
                $s=null; if (!empty($b['session_id'])) $s=$this->db->one('SELECT * FROM sesiones_uso WHERE id=?',[(int)$b['session_id']]);
                if (!empty($b['session_id'])&&!$s) abortRequest('Sesión no encontrada.',404);
                $pc=!empty($b['mac_address'])?$this->pc((string)$b['mac_address']):($s?$this->db->one('SELECT * FROM computadoras WHERE id=?',[$s['computadora_id']]):null);
                if (!$pc) abortRequest('Se requiere equipo o sesión.'); if ($s&&(int)$s['computadora_id']!==(int)$pc['id']) abortRequest('La sesión no corresponde al equipo.');
                if ($s && $s['hora_fin'] !== null) return; // Un cierre repetido no termina una sesión posterior.
                $reason=$b['motivo']??'USUARIO'; if (!in_array($reason,['USUARIO','ADMIN_FORZADO','DESCONEXION','TIEMPO_AGOTADO','CIERRE_MASIVO'],true)) abortRequest('Motivo inválido.'); $this->lock($pc,$reason);
            }); $this->event('pc:status_change'); return ['success'=>true,'message'=>'Sesión finalizada.'];
        }
        abortRequest('No encontrado.',404);
    }
    public function edit(string $kind,string $key,array $b): array {
        if (!in_array($kind,['alumnos','profesores','materias','horarios','computadoras'],true)) abortRequest('No encontrado.',404);
        $id=$kind==='alumnos'?$key:validInt($key,'ID',1,2147483647); $column=$kind==='alumnos'?'numero_control':'id';
        $result=$this->db->tx(function() use($kind,$id,$column,$b) {
            $old=$this->db->one("SELECT * FROM $kind WHERE $column=?",[$id]); if (!$old||($kind==='computadoras'&&$old['deleted_at'])) abortRequest('Registro no encontrado.',404);
            if ($kind==='alumnos'&&isset($b['numero_control'])&&$b['numero_control']!==$id) abortRequest('El número de control se conserva para el historial.');
            if ($kind==='horarios') $r=$this->scheduleValues($b,(int)$id);
            elseif ($kind==='computadoras') { if (isset($b['mac_address'])&&$b['mac_address']!==$old['mac_address']) abortRequest('No se puede cambiar la MAC.'); $r=['nombre_equipo'=>validText($b['nombre_equipo']??null,'Nombre',50),'laboratorio_id'=>validInt($b['laboratorio_id']??null,'Laboratorio',1,2147483647)]; $this->reference('laboratorios',$r['laboratorio_id']); }
            else $r=$this->directoryValues($kind,$b);
            $this->db->update($kind,$r,$column,$id); return array_merge($old,$r);
        });
        if ($kind==='computadoras') { if ($this->online($result['mac_address'])) $this->command($result['mac_address'],'client:metadata',['pc_name'=>$result['nombre_equipo'],'laboratorio_id'=>(int)$result['laboratorio_id']]); $this->event('pc:status_change'); }
        else { $this->event('directory:updated'); $this->event('schedule:updated'); }
        return ['success'=>true,'message'=>'Cambios guardados.','data'=>$result];
    }
    public function attendanceRoute(string $method,string $action,string $end,array $b,array $q): array {
        if ($method==='GET'&&$action==='today') {
            $date=$q['fecha']??schoolToday(); $day=dayOf($date); $records=array_column($this->db->all('SELECT * FROM asistencias WHERE fecha=?',[$date]),null,'horario_id'); $result=[];
            foreach($this->schedules() as $h) { if ((int)$h['dia_semana']!==$day||(!empty($q['laboratorio_id'])&&$q['laboratorio_id']!=='all'&&(int)$q['laboratorio_id']!==(int)$h['laboratorio_id'])) continue;
                $h['horario_id']=(int)$h['id']; $h['en_curso']=$date===schoolToday()&&date('H:i:s')>=$h['hora_inicio']&&date('H:i:s')<$h['hora_fin']; $h['asistencia']=$records[$h['id']]??['id'=>null,'estado'=>'PENDIENTE','hora_registro'=>null,'observaciones'=>'','origen_registro'=>null]; $result[]=$h;
            }
            $stats=['total'=>count($result),'en_curso'=>count(array_filter($result,fn($h)=>$h['en_curso']))]; foreach(['PRESENTE'=>'presentes','RETARDO'=>'retardos','FALTA'=>'faltas','JUSTIFICADO'=>'justificados','PENDIENTE'=>'pendientes'] as $s=>$key) $stats[$key]=count(array_filter($result,fn($h)=>$h['asistencia']['estado']===$s)); return ['success'=>true,'fecha'=>$date,'dia_semana'=>$day,'stats'=>$stats,'data'=>$result];
        }
        if ($method==='GET'&&$action==='record') { $this->classDate((int)($q['horario_id']??0),$q['fecha']??''); return ['success'=>true,'data'=>$this->db->one('SELECT * FROM asistencias WHERE horario_id=? AND fecha=?',[(int)$q['horario_id'],$q['fecha']])]; }
        if ($method==='POST'&&$action==='mark') {
            $date=$b['fecha']??schoolToday(); $state=$b['estado']??''; $notes=validText($b['observaciones']??'','Observaciones',2000,false); $origin=$b['origen_registro']??'WEB';
            if (!in_array($state,['PRESENTE','RETARDO','FALTA','JUSTIFICADO'],true)||!in_array($origin,['WEB','ADMIN_LOCAL'],true)) abortRequest('Estado u origen inválido.');
            $payload=$this->db->tx(function() use($date,$state,$notes,$origin,$b) {
                $h=$this->classDate((int)($b['horario_id']??0),$date); if ((int)$h['profesor_id']!==(int)($b['profesor_id']??0)) abortRequest('El docente no corresponde a la clase.');
                $old=$this->db->one('SELECT * FROM asistencias WHERE horario_id=? AND fecha=?',[$h['id'],$date]);
                if ($old&&(int)$old['profesor_id']!==(int)$h['profesor_id']) abortRequest('La asistencia existente corresponde a otro docente.',409);
                $row=['horario_id'=>(int)$h['id'],'profesor_id'=>(int)$h['profesor_id'],'fecha'=>$date,'hora_registro'=>date('H:i:s'),'estado'=>$state,'observaciones'=>$notes,'origen_registro'=>$origin];
                if ($old) { $id=(int)$old['id']; $this->db->update('asistencias',$row,'id',$id); } else $id=$this->db->insert('asistencias',$row); return ['id'=>$id,...$row];
            }); $this->event('attendance:updated',$payload); return ['success'=>true,'message'=>'Asistencia guardada.','data'=>$payload];
        }
        if ($method==='GET'&&$action==='history') return ['success'=>true,'data'=>$this->filter($this->attendanceHistory(),$q,true)];
        if ($method==='GET'&&$action==='stats') { $records=$this->db->all('SELECT * FROM asistencias'); $stats=['total_registros'=>count($records)]; foreach(['PRESENTE'=>'presentes','RETARDO'=>'retardos','FALTA'=>'faltas','JUSTIFICADO'=>'justificados'] as $state=>$key) $stats[$key]=count(array_filter($records,fn($r)=>$r['estado']===$state)); $stats['porcentaje_puntualidad']=count($records)?round(100*$stats['presentes']/count($records)):100; return ['success'=>true,'data'=>$stats]; }
        abortRequest('No encontrado.',404);
    }
    public function classDate(int $id,string $date): array { $day=dayOf($date); $h=$this->db->one('SELECT * FROM horarios WHERE id=?'.($this->db->driver==='mysql'?' FOR UPDATE':''),[$id]); if (!$h) abortRequest('Horario no encontrado.',404); if ((int)$h['dia_semana']!==$day) abortRequest('La fecha debe corresponder al día de esta clase.'); return $h; }
    public function filter(array $rows,array $q,bool $attendance=false): array {
        return array_values(array_filter($rows,function($r) use($q,$attendance) {
            $date=$attendance?$r['fecha']:(new DateTimeImmutable($r['hora_inicio']))->setTimezone(new DateTimeZone('America/Cancun'))->format('Y-m-d');
            foreach(['laboratorio_id','profesor_id'] as $key) if (!empty($q[$key])&&(string)($r[$key]??'')!==(string)$q[$key]) return false;
            foreach(['numero_control','mac_address'] as $key) if (!empty($q[$key])&&stripos((string)($r[$key]??''),(string)$q[$key])===false) return false;
            if (!empty($q['fecha'])&&$date!==$q['fecha']) return false;
            if (!empty($q['fecha_inicio'])&&$date<$q['fecha_inicio']) return false; if (!empty($q['fecha_fin'])&&$date>$q['fecha_fin']) return false;
            if ($attendance&&!empty($q['estado'])&&$r['estado']!==$q['estado']) return false;
            if (!$attendance&&isset($q['estado'])&&(($q['estado']==='en_curso'&&!$r['en_curso'])||($q['estado']==='finalizadas'&&$r['en_curso']))) return false; return true;
        }));
    }
    public function auditRoute(string $action,array $q): array {
        if ($action==='sessions') { $rows=$this->filter($this->sessions(),$q); return ['success'=>true,'total'=>count($rows),'data'=>$rows]; }
        if ($action==='stats') {
            $pcs=$this->computers(); $s=$this->sessions(); $today=$this->filter($s,['fecha'=>schoolToday()]); $minutes=array_sum(array_column($s,'duracion_minutos'));
            $stats=['total_laboratorios'=>count($this->db->all('SELECT id FROM laboratorios')),'total_computadoras'=>count($pcs),'sesiones_hoy'=>count($today),'minutos_totales_hoy'=>array_sum(array_column($today,'duracion_minutos')),'alumnos_registrados'=>count($this->db->all('SELECT numero_control FROM alumnos')),'total_sesiones_historicas'=>count($s),'horas_totales_historicas'=>round($minutes/60,1),'promedio_sesion_minutos'=>count($s)?round($minutes/count($s)):0,'alumnos_unicos_atendidos'=>count(array_unique(array_column($s,'numero_control'))),'tasa_uso_computadoras'=>count($pcs)?round(100*count(array_intersect(array_column($pcs,'id'),array_unique(array_column($s,'computadora_id'))))/count($pcs)):0];
            foreach(['EN_USO'=>'computadoras_en_uso','BLOQUEADA'=>'computadoras_bloqueadas','DESCONECTADA'=>'computadoras_desconectadas'] as $state=>$key) $stats[$key]=count(array_filter($pcs,fn($p)=>$p['estado']===$state)); return ['success'=>true,'stats'=>$stats];
        }
        abortRequest('No encontrado.',404);
    }
}
