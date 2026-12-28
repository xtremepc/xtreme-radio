<?php
// Riceve le segnalazioni di stazioni che non si ascoltano da Xtreme Radio.
// Salva solo i sei campi del payload più la data. L'IP serve solo, come hash
// con sale, per il limite di 20 segnalazioni all'ora: non viene mai salvato in chiaro.
declare(strict_types=1);

ini_set('display_errors', '0');
ini_set('log_errors', '0');
error_reporting(0);

const MAX_BODY = 8192; // i campi al massimo con caratteri non ASCII scritti come \uXXXX superano 4 KB
const RATE_LIMIT = 20;
const RATE_WINDOW = 3600;
const FIELDS = [
    'stationId' => 100, 'stationName' => 200, 'streamUrl' => 500,
    'error' => 200, 'appVersion' => 30, 'os' => 100,
];
// Campi che l'app può mandare vuoti (testo mancante).
const OPTIONAL = ['stationName', 'streamUrl', 'error', 'appVersion', 'os'];
// I file privati sono PHP che terminano subito: una GET diretta non mostra nulla,
// anche se il server ignora .htaccess (nginx, AllowOverride off).
const GUARD = "<?php exit; ?>\n";

function reply(int $status, array $body, array $headers = []): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    foreach ($headers as $h) header($h);
    echo json_encode($body);
    exit;
}

function fail(int $status, string $error, array $headers = []): never {
    reply($status, ['ok' => false, 'error' => $error], $headers);
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') fail(405, 'method', ['Allow: POST']);

$type = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0]));
if ($type !== 'application/json') fail(400, 'content-type');

$length = $_SERVER['CONTENT_LENGTH'] ?? null;
if ($length !== null && (int)$length > MAX_BODY) fail(400, 'too-large');
$raw = (string)file_get_contents('php://input', false, null, 0, MAX_BODY + 1);
if (strlen($raw) > MAX_BODY) fail(400, 'too-large');

$data = json_decode($raw, true);
if (!is_array($data) || array_is_list($data)) fail(400, 'json');

$row = [];
foreach (FIELDS as $name => $max) {
    $v = $data[$name] ?? null;
    if (!is_string($v) || ($v === '' && !in_array($name, OPTIONAL, true)) || mb_strlen($v, 'UTF-8') > $max) fail(400, 'field');
    $row[$name] = $v;
}
$row['date'] = gmdate('Y-m-d\TH:i:s\Z');

// Nel sito xtremepc.it le segnalazioni vanno in storage/ (chiusa al web e mai svuotata dal deploy);
// altrove (o se storage/ non c'è) restano in segnalazioni/ accanto a questo file.
$storage = dirname(__DIR__) . '/storage';
if (is_dir($storage) && is_writable($storage)) {
    $dir = $storage . '/radio-segnalazioni';
    if (!is_dir($dir)) @mkdir($dir, 0755);
} else {
    $dir = __DIR__ . '/segnalazioni';
}
if (!is_dir($dir) || !is_writable($dir)) fail(500, 'storage');

// Sale lato server, creato al primo uso (scrittura sotto lock, poi rilettura).
function readGuarded($fh): string {
    rewind($fh);
    $c = (string)stream_get_contents($fh);
    return str_starts_with($c, GUARD) ? substr($c, strlen(GUARD)) : '';
}
$sf = @fopen($dir . '/.sale.php', 'c+');
if ($sf === false || !flock($sf, LOCK_EX)) fail(500, 'storage');
$salt = trim(readGuarded($sf));
if (strlen($salt) < 32) {
    $salt = bin2hex(random_bytes(32));
    ftruncate($sf, 0); rewind($sf);
    fwrite($sf, GUARD . $salt . "\n"); fflush($sf);
}
flock($sf, LOCK_UN); fclose($sf);
// Il sito sta dietro nginx e Varnish: REMOTE_ADDR è il proxy (indirizzo locale o privato).
// Solo in quel caso l'IP vero si prende da X-Forwarded-For, partendo da destra (l'ultimo
// indirizzo pubblico l'ha aggiunto il nostro proxy; quelli a sinistra li può inventare il client).
function client_ip(): string {
    $remote = (string) ($_SERVER['REMOTE_ADDR'] ?? '');
    $public = static fn(string $ip): bool => filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) !== false;
    if ($remote === '' || $public($remote)) return $remote;
    $hops = array_reverse(array_map('trim', explode(',', (string) ($_SERVER['HTTP_X_FORWARDED_FOR'] ?? ''))));
    foreach ($hops as $ip) {
        if ($public($ip)) return $ip;
    }
    return $remote;
}
$hash = hash('sha256', client_ip() . '|' . $salt);

// Limite per IP (hash): tiene gli orari delle ultime segnalazioni, scarta i vecchi.
$rateFile = $dir . '/limiti.php';
$fh = @fopen($rateFile, 'c+');
if ($fh === false || !flock($fh, LOCK_EX)) fail(500, 'storage');
$now = time();
$table = json_decode(readGuarded($fh), true);
if (!is_array($table)) $table = [];
foreach ($table as $k => $times) {
    $times = is_array($times) ? array_values(array_filter($times, fn($t) => is_int($t) && $t > $now - RATE_WINDOW)) : [];
    if ($times) $table[$k] = $times; else unset($table[$k]);
}
$mine = $table[$hash] ?? [];
if (count($mine) >= RATE_LIMIT) {
    flock($fh, LOCK_UN); fclose($fh);
    fail(429, 'rate-limit', ['Retry-After: ' . max(1, $mine[0] + RATE_WINDOW - $now)]);
}

$file = $dir . '/' . gmdate('Y-m') . '.jsonl.php';
$line = json_encode($row, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n";
$ok = false;
$lf = @fopen($file, 'c+');
if ($lf !== false && flock($lf, LOCK_EX)) {
    fseek($lf, 0, SEEK_END);
    $out = (ftell($lf) === 0 ? GUARD : '') . $line;
    $ok = fwrite($lf, $out) === strlen($out);
    fflush($lf); flock($lf, LOCK_UN);
}
if ($lf !== false) fclose($lf);
if ($ok) {
    $mine[] = $now;
    $table[$hash] = $mine;
    ftruncate($fh, 0); rewind($fh);
    fwrite($fh, GUARD . json_encode($table));
    fflush($fh);
}
flock($fh, LOCK_UN); fclose($fh);

if (!$ok) fail(500, 'storage');
reply(200, ['ok' => true]);
