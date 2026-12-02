<?php
declare(strict_types=1);
use Shuchkin\SimpleXLSX;
use Shuchkin\SimpleXLSXGen;

final class Files {
    public function __construct(private Application $app) {}
    private const COLUMNS=['alumnos'=>['numero_control','nombre','carrera','semestre','activo'],'profesores'=>['clave_empleado','nombre','correo','telefono','activo']];
    public static function csv(array $matrix,string $filename): never {
        header('Content-Type: text/csv; charset=utf-8'); header('Content-Disposition: attachment; filename="'.$filename.'"'); echo "\xEF\xBB\xBF"; $out=fopen('php://output','wb');
        foreach($matrix as $row) { $row=array_map(function($v) { $v=(string)($v??''); if (preg_match('/^\s*[=+@-]/u',$v)) $v="'".$v; return $v; },$row); fputcsv($out,$row,',','"','',"\r\n"); } fclose($out); exit;
    }
    public function directory(string $method,string $kind,string $action,array $q,string $raw): array {
        $columns=self::COLUMNS[$kind]??null; if (!$columns) abortRequest('Directorio no encontrado.',404); $db=$this->app->db;
        if ($method==='GET'&&$action==='export') {
            $format=$q['format']??'xlsx'; if (!in_array($format,['csv','xlsx'],true)) abortRequest('Formato inválido.');
            $matrix=[$columns]; if (($q['template']??'')!=='1') foreach($db->all("SELECT * FROM $kind ORDER BY nombre") as $r) $matrix[]=array_map(fn($c)=>$r[$c]??'',$columns);
            if ($format==='csv') self::csv($matrix,$kind.'.csv');
            // Fuerza texto para preservar identificadores y no interpretar valores como HTML/fórmulas.
            $matrix=array_map(fn($r)=>array_map(fn($v)=>SimpleXLSXGen::raw((string)$v),$r),$matrix);
            header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); header('Content-Disposition: attachment; filename="'.$kind.'.xlsx"'); echo (string)SimpleXLSXGen::fromArray($matrix,$kind); exit;
        }
        if ($method!=='POST'||$action!=='import') abortRequest('No encontrado.',404);
        if (!$raw) abortRequest('Selecciona un archivo.');
        $filename=rawurldecode($_SERVER['HTTP_X_FILENAME']??''); $ext=strtolower(pathinfo($filename,PATHINFO_EXTENSION)); $matrix=[];
        if ($ext==='csv') {
            $raw=preg_replace('/^\xEF\xBB\xBF/','',$raw); if (!mb_check_encoding($raw,'UTF-8')) abortRequest('El CSV debe estar codificado en UTF-8.');
            $first=strtok($raw,"\r\n")?:''; $delimiter=str_contains($first,';')&&!str_contains($first,',')?';':',';
            $stream=fopen('php://temp','w+'); fwrite($stream,$raw); rewind($stream);
            while(($row=fgetcsv($stream,0,$delimiter,'"',''))!==false) { if (count($matrix)>10000) abortRequest('Máximo 10,000 registros.'); if (count($row)===1&&trim((string)$row[0])==='') continue; $matrix[]=$row; } fclose($stream);
        } elseif ($ext==='xlsx') {
            self::checkZip($raw);
            $xlsx=SimpleXLSX::parseData($raw); if (!$xlsx) abortRequest('El archivo Excel no es válido.');
            [$cols,$rows]=$xlsx->dimension(0); if ($cols>30||$rows>10001) abortRequest('Máximo 10,000 registros y 30 columnas.');
            foreach($xlsx->readRowsEx(0,10002) as $row) {
                $values=[]; foreach($row as $cell) { if (!empty($cell['f'])) abortRequest('No se permiten fórmulas. Pega los datos como valores.'); $values[]=(string)$cell['value']; } $matrix[]=$values;
            }
        } else abortRequest('Selecciona CSV o Excel .xlsx.');
        if (!$matrix||count($matrix)>10001) abortRequest('Archivo vacío o supera 10,000 registros.');
        $headers=array_map(fn($v)=>str_replace(' ','_',mb_strtolower(trim((string)$v))),array_shift($matrix));
        if (count(array_unique($headers))!==count($headers)) abortRequest('Encabezados duplicados.');
        $key=$columns[0]; foreach([$key,'nombre'] as $required) if (!in_array($required,$headers,true)) abortRequest('Falta la columna '.$required.'.');
        $seen=[]; $rows=[]; $errors=[];
        foreach($matrix as $i=>$cells) {
            if (!array_filter($cells,fn($v)=>trim((string)$v)!=='')) continue;
            try {
                if ($ext==='csv'&&count($cells)!==count($headers)) abortRequest('Cantidad de columnas incorrecta.');
                $r=[]; foreach($headers as $index=>$h) $r[$h]=trim((string)($cells[$index]??''));
                $identifier=validText($r[$key]??'','Identificador',20); if (!preg_match('/^[\p{L}\p{N}._-]+$/u',$identifier)) abortRequest('Identificador inválido.');
                $normalized=mb_strtolower($identifier); if (isset($seen[$normalized])) abortRequest('Identificador duplicado en el archivo.'); $seen[$normalized]=true;
                foreach(['semestre','activo'] as $optional) if (($r[$optional]??'')==='') unset($r[$optional]);
                $row=$this->app->directoryValues($kind,$r); $row[$key]=$identifier; $rows[]=$row;
            } catch(HttpError $e) { $errors[]=['fila'=>$i+2,'mensaje'=>$e->getMessage()]; }
        }
        if ($errors) throw new HttpError('No se importó ningún registro. Corrige las filas indicadas.',422,['errors'=>array_slice($errors,0,100),'total_errors'=>count($errors)]);
        if (!$rows) abortRequest('No hay registros para importar.');
        if (($q['preview']??'')==='1') return ['success'=>true,'total'=>count($rows),'preview'=>array_slice($rows,0,5)];
        $counts=$db->tx(function() use($db,$kind,$key,$rows) { $inserted=0; $skipped=0; foreach($rows as $row) { if ($db->one("SELECT $key FROM $kind WHERE $key=?",[$row[$key]])) { $skipped++; continue; } $db->insert($kind,$row); $inserted++; } return compact('inserted','skipped'); });
        $this->app->event('directory:updated'); return ['success'=>true,...$counts,'message'=>$counts['inserted'].' registros importados; '.$counts['skipped'].' existentes omitidos.'];
    }
    public static function checkZip(string $data): void {
        $end=strrpos($data,"PK\x05\x06"); if ($end===false||strlen($data)-$end<22) abortRequest('Excel comprimido inválido.');
        $meta=unpack('ventries',substr($data,$end+10,2)); $count=$meta['entries']; $offset=unpack('Voffset',substr($data,$end+16,4))['offset']; $total=0;
        if ($count>2000) abortRequest('Excel demasiado complejo.');
        for($i=0;$i<$count;$i++) {
            if (substr($data,$offset,4)!=="PK\x01\x02"||strlen($data)<$offset+46) abortRequest('Excel comprimido inválido.');
            $size=unpack('Vsize',substr($data,$offset+24,4))['size']; $total+=$size; if ($total>32*1024*1024) abortRequest('El Excel supera el límite descomprimido de 32 MB.');
            $lengths=unpack('vname/vextra/vcomment',substr($data,$offset+28,6)); $offset+=46+array_sum($lengths);
        }
    }
    public function wallpaper(string $method,string $action,string $raw): array {
        $db=$this->app->db;
        if ($method==='POST') {
            $info=@getimagesizefromstring($raw); if (!$info||!in_array($info['mime'],['image/png','image/jpeg'],true)||$info[0]*$info[1]>40000000) abortRequest('Selecciona PNG o JPEG válido, máximo 5 MB y 40 megapíxeles.');
            $value=['type'=>$info['mime'],'version'=>bin2hex(random_bytes(12)),'data'=>base64_encode($raw)];
            $db->tx(function() use($db,$value) { $db->run('DELETE FROM app_settings WHERE setting_key=?',['wallpaper']); $db->insert('app_settings',['setting_key'=>'wallpaper','setting_value'=>json_encode($value,JSON_THROW_ON_ERROR)]); });
            $url='/api/settings/wallpaper/image?v='.$value['version']; $this->app->event('settings:wallpaper',['url'=>$url]); return ['success'=>true,'url'=>$url];
        }
        $row=$db->one('SELECT setting_value FROM app_settings WHERE setting_key=?',['wallpaper']); $value=$row?json_decode($row['setting_value'],true):null;
        if ($action==='image') { header('Cache-Control: no-cache'); header('Content-Type: '.($value['type']??'image/png')); echo $value?base64_decode($value['data'],true):file_get_contents(__DIR__.'/../public/assets/lockscreen-default.png'); exit; }
        return ['success'=>true,'url'=>'/api/settings/wallpaper/image?v='.($value['version']??'default')];
    }
    public function audit(string $path,array $q): never {
        $attendance=str_contains($path,'attendance'); $rows=$this->app->filter($attendance?$this->app->attendanceHistory():$this->app->sessions(),$q,$attendance);
        $map=$attendance?['Profesor'=>'profesor_nombre','Clave_Empleado'=>'profesor_clave','Asignatura'=>'materia_nombre','Clave_Materia'=>'materia_clave','Laboratorio'=>'laboratorio_nombre','Grupo'=>'grupo','Fecha'=>'fecha','Hora_Inicio'=>'hora_inicio','Hora_Fin'=>'hora_fin','Hora_Registro'=>'hora_registro','Estado'=>'estado','Observaciones'=>'observaciones','Origen'=>'origen_registro']:['ID'=>'id','Numero_Control'=>'numero_control','Alumno'=>'alumno_nombre','Carrera'=>'carrera','Laboratorio'=>'laboratorio_nombre','Equipo'=>'nombre_equipo','MAC_Address'=>'mac_address','Hora_Inicio'=>'hora_inicio','Hora_Fin'=>'hora_fin','Duracion_Minutos'=>'duracion_minutos','Motivo'=>'motivo_fin'];
        self::csv([array_keys($map),...array_map(fn($r)=>array_map(fn($k)=>$r[$k]??'',array_values($map)),$rows)],$attendance?'asistencia_docente.csv':'auditoria_sesiones.csv');
    }
}
