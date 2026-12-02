<?php
declare(strict_types=1);
final class HttpError extends RuntimeException {
    public function __construct(string $message, public int $status=400, public array $details=[]) { parent::__construct($message); }
}
function abortRequest(string $message,int $status=400): never { throw new HttpError($message,$status); }
function output(array $data,int $status=200): never { http_response_code($status); header('Content-Type: application/json; charset=utf-8'); echo json_encode($data,JSON_UNESCAPED_UNICODE|JSON_INVALID_UTF8_SUBSTITUTE|JSON_THROW_ON_ERROR); exit; }
function validText(mixed $value,string $label,int $max,bool $required=true): string {
    if (!is_string($value)) abortRequest("$label inválido."); $s=trim($value);
    if (($required && $s==='') || mb_strlen($s)>$max) abortRequest("$label: máximo $max caracteres".($required?', obligatorio.':'.')); return $s;
}
function validInt(mixed $value,string $label,int $min,int $max): int {
    if (is_bool($value) || !is_scalar($value) || !preg_match('/^\d+$/',(string)$value) || (int)$value<$min || (int)$value>$max) abortRequest("$label debe estar entre $min y $max."); return (int)$value;
}
function schoolToday(): string { return date('Y-m-d'); }
function dayOf(string $date): int {
    $d=DateTimeImmutable::createFromFormat('!Y-m-d',$date);
    if (!$d || $d->format('Y-m-d')!==$date) abortRequest('Selecciona una fecha válida.'); return (int)$d->format('N');
}
function utcNow(): string { return gmdate('Y-m-d\TH:i:s\Z'); }
function timeOf(mixed $value): int { return strtotime((string)$value) ?: 0; }
function loadEnvironment(string $file): void {
    if (!is_file($file)) return;
    foreach(file($file,FILE_IGNORE_NEW_LINES|FILE_SKIP_EMPTY_LINES) as $line) {
        if (str_starts_with(trim($line),'#') || !str_contains($line,'=')) continue;
        [$key,$value]=explode('=',$line,2); $key=trim($key);
        if (getenv($key)===false && preg_match('/^[A-Z_][A-Z0-9_]*$/',$key)) putenv($key.'='.trim(trim($value),"\"'"));
    }
}
