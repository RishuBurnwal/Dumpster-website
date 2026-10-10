<?php
/**
 * Front controller for the deployed TanStack Start app.
 *
 * nginx's PHP-FPM already hands non-static requests to this file, so it is the natural entry point.
 * It starts the Node SSR server (once) and reverse-proxies the request to it.
 *
 * Why PHP: the SSH/panel user cannot edit nginx config on this host and this app slot is a PHP slot
 * (`fastcgi_pass unix:/var/run/fpm-cloudways.sock`). PHP + proc_open is available, so this is the
 * only door nginx already opens for us. The app itself still runs in its real Node runtime.
 *
 * BUG-017 NOTE: the first version of this file began with a docblock-only prologue; PHP saw no
 * executable statement before the first output/flush and the FPM/opcache path returned the file's
 * SOURCE instead of running it (a trivial `<?php echo ... ?>` in the same path executed fine, so the
 * content, not the name/permissions, was at fault). Keep an executable guard statement right after
 * the opening tag so the file is unambiguously a script.
 *
 * Config comes from .env beside this file; nothing is hardcoded.
 */

if (!defined('APP_FRONT_CONTROLLER')) {
    define('APP_FRONT_CONTROLLER', 1);
}

$__app_t0 = microtime(true);
$__app_root = __DIR__;

// ---- config ---------------------------------------------------------------
$__app_cfg = [];
if (is_readable($__app_root . '/.env')) {
    foreach (file($__app_root . '/.env', FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $__line) {
        $__line = trim($__line);
        if ($__line === '' || $__line[0] === '#' || strpos($__line, '=') === false) {
            continue;
        }
        [$__k, $__v] = explode('=', $__line, 2);
        $__app_cfg[trim($__k)] = trim($__v, " \t\"'");
    }
}

$__cfg = static function (string $key, string $default) use ($__app_cfg): string {
    return (isset($__app_cfg[$key]) && $__app_cfg[$key] !== '') ? $__app_cfg[$key] : $default;
};

$nodeHost = $__cfg('APP_NODE_HOST', '127.0.0.1');
$nodePort = (int) $__cfg('APP_NODE_PORT', '3000');
$timeout  = (int) $__cfg('APP_PROXY_TIMEOUT', '60');
$nodeBin  = $__cfg('APP_NODE_BIN', 'node');
$entry    = $__app_root . '/server/index.mjs';

$lockFile = sys_get_temp_dir() . '/dumpster-' . md5($__app_root) . '.lock';
$logFile  = sys_get_temp_dir() . '/dumpster-' . md5($__app_root) . '.log';

// ---- helpers --------------------------------------------------------------
function app_upstream_open(string $host, int $port, int $timeoutMs = 300): bool
{
    $errno = 0;
    $errstr = '';
    $sock = @fsockopen($host, $port, $errno, $errstr, $timeoutMs / 1000);
    if ($sock) {
        fclose($sock);
        return true;
    }
    return false;
}

function app_start_node(
    string $nodeBin,
    string $entry,
    string $root,
    string $host,
    int $port,
    string $logFile,
    string $lockFile
): bool {
    // flock is atomic, so only one concurrent request can win the race to spawn the server.
    $fh = @fopen($lockFile, 'c');
    if ($fh === false) {
        return false;
    }
    if (!flock($fh, LOCK_EX | LOCK_NB)) {
        fclose($fh); // another request is already starting it
        return false;
    }

    $started = false;
    try {
        if (!app_upstream_open($host, $port)) {
            $cmd = escapeshellcmd($nodeBin) . ' ' . escapeshellarg($entry);
            $env = 'PORT=' . $port . ' NODE_ENV=production';
            // setsid + nohup detaches the server so it outlives this PHP request.
            $full = 'cd ' . escapeshellarg($root) . ' && ' . $env . ' nohup setsid ' . $cmd
                  . ' >> ' . escapeshellarg($logFile) . ' 2>&1 < /dev/null &';
            @exec($full);
            for ($i = 0; $i < 40; $i++) {
                usleep(150000);
                if (app_upstream_open($host, $port, 200)) {
                    $started = true;
                    break;
                }
            }
        }
    } finally {
        flock($fh, LOCK_UN);
        fclose($fh);
    }

    return $started;
}

// ---- ensure the app server is up -----------------------------------------
if (!app_upstream_open($nodeHost, $nodePort)) {
    app_start_node($nodeBin, $entry, $__app_root, $nodeHost, $nodePort, $logFile, $lockFile);
}

if (!app_upstream_open($nodeHost, $nodePort)) {
    http_response_code(503);
    header('Content-Type: text/html; charset=utf-8');
    header('Retry-After: 5');
    echo '<!doctype html><meta charset="utf-8"><title>Starting</title>'
       . '<div style="font:16px system-ui;padding:2.5rem;text-align:center">'
       . '<h1 style="font-size:1.25rem">Application is starting&hellip;</h1>'
       . '<p>Please refresh in a moment.</p></div>';
    exit;
}

// ---- forward the request to the Node server -------------------------------
$scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
$hostHeader = $_SERVER['HTTP_HOST'] ?? 'localhost';
$uri = $_SERVER['REQUEST_URI'] ?? '/';

// Talk to the Node server DIRECTLY on loopback. Using the public hostname here would send the request
// back through nginx/Varnish (the very path we are already inside), which loops until it times out --
// measured as "Operation timed out after 60000 ms with 0 bytes received".
$ch = curl_init('http://' . $nodeHost . ':' . $nodePort . $uri);
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HEADER         => true,
    CURLOPT_FOLLOWLOCATION => false,
    CURLOPT_TIMEOUT        => $timeout,
    CURLOPT_CONNECTTIMEOUT => 10,
    CURLOPT_CUSTOMREQUEST  => $_SERVER['REQUEST_METHOD'] ?? 'GET',
]);

// Rebuild the incoming headers, skipping hop-by-hop ones and anything curl must own.
$skip = ['host', 'connection', 'content-length', 'accept-encoding', 'transfer-encoding', 'keep-alive', 'upgrade'];
$headers = [
    // The upstream is loopback, so the app would otherwise see Host: 127.0.0.1:3000. Forward the real
    // host so the app can build correct absolute URLs.
    'Host: ' . $hostHeader,
    'X-Forwarded-For: ' . ($_SERVER['REMOTE_ADDR'] ?? ''),
    'X-Forwarded-Proto: ' . $scheme,
    'X-Forwarded-Host: ' . $hostHeader,
    'X-Real-IP: ' . ($_SERVER['REMOTE_ADDR'] ?? ''),
    'Accept-Encoding: identity',
];
foreach ($_SERVER as $k => $v) {
    if (strpos((string) $k, 'HTTP_') !== 0) {
        continue;
    }
    $name = str_replace('_', '-', strtolower(substr((string) $k, 5)));
    if (in_array($name, $skip, true)) {
        continue;
    }
    $headers[] = ucwords($name, '-') . ': ' . $v;
}
curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);

if (!empty($_COOKIE)) {
    $pairs = [];
    foreach ($_COOKIE as $ck => $cv) {
        $pairs[] = $ck . '=' . $cv;
    }
    curl_setopt($ch, CURLOPT_COOKIE, implode('; ', $pairs));
}

$body = file_get_contents('php://input');
if ($body !== false && $body !== '') {
    curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
}

$response = curl_exec($ch);
if ($response === false) {
    $err = curl_error($ch);
    curl_close($ch);
    http_response_code(502);
    header('Content-Type: text/html; charset=utf-8');
    echo '<!doctype html><meta charset="utf-8"><title>Bad gateway</title>'
       . '<div style="font:16px system-ui;padding:2.5rem;text-align:center">'
       . '<h1 style="font-size:1.25rem">Upstream unavailable</h1>'
       . '<p>The application server did not respond.</p></div>';
    error_log('dumpster proxy: ' . $err);
    exit;
}

$status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$headerSize = curl_getinfo($ch, CURLINFO_HEADER_SIZE);
curl_close($ch);

$rawHeaders = substr($response, 0, $headerSize);
$content = substr($response, $headerSize);

http_response_code($status ?: 502);
foreach (explode("\r\n", $rawHeaders) as $i => $line) {
    if ($i === 0 || trim($line) === '') {
        continue;
    }
    // Length and encoding are recomputed by PHP/nginx for this response.
    if (stripos($line, 'Transfer-Encoding:') === 0
        || stripos($line, 'Connection:') === 0
        || stripos($line, 'Content-Length:') === 0
        || stripos($line, 'Content-Encoding:') === 0
    ) {
        continue;
    }
    header($line, false);
}
header('X-Served-By: php-fpm->node');
header('X-Proxy-Ms: ' . (int) ((microtime(true) - $__app_t0) * 1000));

echo $content;
