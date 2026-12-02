<?php
declare(strict_types=1);

final class Database {
    public PDO $pdo;
    public string $driver;
    public function __construct() {
        $this->driver = getenv('DB_DRIVER') ?: 'sqlite';
        if (!in_array($this->driver, ['sqlite', 'mysql'], true)) throw new RuntimeException('DB_DRIVER inválido.');
        if ((getenv('APP_ENV') ?: 'development') === 'production' && $this->driver !== 'mysql') throw new RuntimeException('Producción requiere MySQL.');
        if ($this->driver === 'sqlite') {
            $file = getenv('SQLITE_PATH') ?: __DIR__.'/../data/ciber.sqlite';
            if ($file !== ':memory:' && !is_dir(dirname($file))) mkdir(dirname($file), 0700, true);
            $this->pdo = new PDO('sqlite:'.$file);
            $this->pdo->exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
        } else {
            $this->pdo = new PDO('mysql:host='.(getenv('DB_HOST') ?: 'localhost').';port='.(getenv('DB_PORT') ?: '3306').';dbname='.(getenv('DB_NAME') ?: 'ciber_control').';charset=utf8mb4', getenv('DB_USER') ?: 'ciber_app', getenv('DB_PASSWORD') ?: '');
            $this->pdo->exec("SET time_zone = '+00:00'");
        }
        $this->pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        $this->pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
        $this->pdo->setAttribute(PDO::ATTR_STRINGIFY_FETCHES, false);
        $this->pdo->exec('CREATE TABLE IF NOT EXISTS php_migrations (version VARCHAR(60) PRIMARY KEY)');
        if (!$this->one('SELECT version FROM php_migrations WHERE version = ?', ['001_transport'])) {
            $this->pdo->exec(file_get_contents(__DIR__.'/../resources/'.$this->driver.'.sql'));
            if ($this->driver === 'sqlite') {
                $columns = $this->pdo->query('PRAGMA table_info(computadoras)')->fetchAll();
                if (!in_array('deleted_at', array_column($columns, 'name'), true)) $this->pdo->exec('ALTER TABLE computadoras ADD COLUMN deleted_at TIMESTAMP NULL DEFAULT NULL');
            } else {
                if (!$this->one("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='computadoras' AND COLUMN_NAME='deleted_at'")) $this->pdo->exec('ALTER TABLE computadoras ADD COLUMN deleted_at TIMESTAMP NULL DEFAULT NULL');
                $this->pdo->exec("ALTER TABLE sesiones_uso MODIFY motivo_fin ENUM('USUARIO','ADMIN_FORZADO','DESCONEXION','TIEMPO_AGOTADO','CIERRE_MASIVO') DEFAULT 'USUARIO'");
            }
            $id = $this->driver === 'sqlite' ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'BIGINT AUTO_INCREMENT PRIMARY KEY';
            $this->pdo->exec("CREATE TABLE IF NOT EXISTS client_connections (mac VARCHAR(17) PRIMARY KEY, token_hash VARCHAR(64) NOT NULL, last_seen BIGINT NOT NULL, connected INT NOT NULL DEFAULT 1)");
            $this->pdo->exec("CREATE TABLE IF NOT EXISTS transport_events (id $id, event_name VARCHAR(60) NOT NULL, target VARCHAR(64) NOT NULL, payload TEXT NOT NULL, created_at BIGINT NOT NULL)");
            $this->pdo->exec("CREATE TABLE IF NOT EXISTS client_commands (id $id, mac VARCHAR(17) NOT NULL, event_name VARCHAR(60) NOT NULL, payload TEXT NOT NULL, acknowledged INT NOT NULL DEFAULT 0, created_at BIGINT NOT NULL)");
            $this->run('INSERT INTO php_migrations(version) VALUES (?)', ['001_transport']);
        }
        if (getenv('DB_SEED') === 'true' && !$this->one('SELECT version FROM php_migrations WHERE version = ?', ['seed_initial'])) { $this->seed(); $this->run('INSERT INTO php_migrations(version) VALUES (?)', ['seed_initial']); }
    }
    public function all(string $sql, array $params=[]): array { $q=$this->pdo->prepare($sql); $q->execute($params); return $q->fetchAll(); }
    public function one(string $sql, array $params=[]): ?array { return $this->all($sql,$params)[0] ?? null; }
    public function run(string $sql, array $params=[]): int { $q=$this->pdo->prepare($sql); $q->execute($params); return $q->rowCount(); }
    public function insert(string $table, array $row): int {
        $this->run('INSERT INTO '.$table.' ('.implode(',',array_keys($row)).') VALUES ('.implode(',',array_fill(0,count($row),'?')).')',array_values($row));
        return (int)$this->pdo->lastInsertId();
    }
    public function update(string $table, array $row, string $key, mixed $id): void {
        $this->run('UPDATE '.$table.' SET '.implode(',',array_map(fn($k)=>$k.'=?',array_keys($row))).' WHERE '.$key.'=?',[...array_values($row),$id]);
    }
    public function tx(callable $work): mixed {
        if ($this->driver==='sqlite') $this->pdo->exec('BEGIN IMMEDIATE'); else $this->pdo->beginTransaction();
        try { $result=$work(); if ($this->driver==='sqlite') $this->pdo->exec('COMMIT'); else $this->pdo->commit(); return $result; }
        catch (Throwable $e) { if ($this->driver==='sqlite') $this->pdo->exec('ROLLBACK'); else $this->pdo->rollBack(); throw $e; }
    }
    public function seed(): void {
        $seed=json_decode(file_get_contents(__DIR__.'/../resources/seed.json'),true,512,JSON_THROW_ON_ERROR);
        $this->tx(function() use($seed) {
            foreach (['laboratorios'=>'id','alumnos'=>'numero_control','profesores'=>'id','materias'=>'id','horarios'=>'id','computadoras'=>'mac_address'] as $table=>$key) {
                foreach($seed[$table] as $row) if (!$this->one("SELECT $key FROM $table WHERE $key=?",[$row[$key]])) $this->insert($table,$row);
            }
        });
    }
}
