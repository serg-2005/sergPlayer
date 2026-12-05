<?php
/**
 * Минимальный cURL-прокси для sergPlayer.
 *
 * Зачем: браузер/webOS не позволяют подменить заголовок User-Agent у fetch().
 * Прокси принимает target URL (в нём уже есть ua и box_mac), пересылает запрос
 * с настоящими User-Agent и X-Device-Mac, возвращает тело и Content-Type.
 *
 * Разместите файл, например, как http://example.com/proxy.php и укажите в
 * настройках приложения «Прокси для заголовков»:
 *     http://example.com/proxy.php?url={url}
 *
 * Ограничьте доступ (Basic Auth/allowlist), если сервер доступен извне.
 */

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: *');

$url = isset($_GET['url']) ? trim($_GET['url']) : '';
if ($url === '' || !preg_match('#^https?://#i', $url)) {
    http_response_code(400);
    header('Content-Type: text/plain; charset=utf-8');
    echo 'Missing or invalid url';
    exit;
}

$query = [];
$parts = parse_url($url);
if (!empty($parts['query'])) {
    parse_str($parts['query'], $query);
}
$ua = isset($query['ua']) && $query['ua'] !== '' ? $query['ua'] : ($_SERVER['HTTP_USER_AGENT'] ?? 'sergPlayer');
$mac = $query['box_mac'] ?? ($query['device_id'] ?? '');

$ch = curl_init($url);
$headers = [
    'User-Agent: ' . $ua,
    'Accept: */*',
];
if ($mac !== '') {
    $headers[] = 'X-Device-Mac: ' . $mac;
    $headers[] = 'X-Box-Mac: ' . $mac;
}

curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_FOLLOWLOCATION => true,
    CURLOPT_MAXREDIRS => 5,
    CURLOPT_CONNECTTIMEOUT => 10,
    CURLOPT_TIMEOUT => 30,
    CURLOPT_ENCODING => '',
    CURLOPT_HTTPHEADER => $headers,
]);

$body = curl_exec($ch);
$status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$contentType = curl_getinfo($ch, CURLINFO_CONTENT_TYPE);
$error = curl_error($ch);
curl_close($ch);

if ($body === false) {
    http_response_code(502);
    header('Content-Type: text/plain; charset=utf-8');
    echo 'Proxy error: ' . $error;
    exit;
}

http_response_code($status ?: 502);
header('Content-Type: ' . ($contentType ?: 'application/octet-stream'));
echo $body;
