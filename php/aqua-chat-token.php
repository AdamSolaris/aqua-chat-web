<?php
/**
 * Токен чата для виджета на сайте (1С-Битрикс). Aqua Delivery, версия 0.2.1.
 *
 * Что делает: если посетитель вошёл на сайте, отдаёт {"token": "<JWT>"} — подписанный вашим закрытым ключом токен
 * чата с идентификатором клиента (формат — документ «Токен чата»). Не вошёл — 401 {"token": null}, и чат работает
 * с гостем. Виджет запрашивает этот адрес со своей же страницы (data-token-url), с куками посетителя.
 *
 * Установка:
 * 1. Положите файл в /local/aqua-chat-token.php.
 * 2. Закрытый ключ ES256 (chat-token-private.pem, тот же, что для приложения) положите ВНЕ корня сайта и укажите путь
 *    ниже в AQUA_CHAT_KEY_FILE. Права — только чтение для пользователя веб-сервера.
 * 3. Допишите aqua_chat_client_id(): она должна вернуть тот же идентификатор клиента, что ваш бэкенд кладёт в токен
 *    для приложения (поле id) и по которому ваш API отдаёт заказы. Пока функция не дописана, токен не выдаётся и
 *    чат работает с гостем.
 * 4. В строку виджета добавьте data-token-url="/local/aqua-chat-token.php".
 */

const AQUA_CHAT_KEY_FILE = '/home/bitrix/chat-token-private.pem'; // путь к закрытому ключу — ВНЕ корня сайта
const AQUA_CHAT_KID = '';    // имя ключа, если вы задали его при передаче открытого ключа; иначе пусто
const AQUA_CHAT_TTL = 3600;  // срок токена, секунды (рекомендуем 60 минут)

/**
 * Идентификатор клиента для поля id токена — ТОТ ЖЕ, что в токене вашего приложения. Не подставляйте ID пользователя
 * Битрикса, если ваш учёт клиентов его не использует: по чужому числу ассистент покажет чужие заказы.
 * Откуда его взять — решать вам: пользовательское поле учётки, поиск по телефону в вашем учёте и т. п.
 * Пустая строка — токен не выдаётся (ответ 401), чат работает с гостем.
 */
function aqua_chat_client_id($user)
{
    return ''; // ← впишите получение идентификатора клиента
}

// ---------------------------------------------------------------------------------------------------------------

function aqua_chat_b64url($data)
{
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

/** Подпись ECDSA из DER (так её отдаёт openssl_sign) в r‖s по 32 байта (так её требует JWT ES256). */
function aqua_chat_der_to_raw($der)
{
    $pos = 0;
    if (ord($der[$pos++]) !== 0x30) {
        return null;
    }
    $len = ord($der[$pos++]);
    if ($len & 0x80) {
        $pos += $len & 0x7f;
    }
    $out = '';
    for ($i = 0; $i < 2; $i++) {
        if (ord($der[$pos++]) !== 0x02) {
            return null;
        }
        $n = ord($der[$pos++]);
        $int = substr($der, $pos, $n);
        $pos += $n;
        $int = ltrim($int, "\x00");
        if (strlen($int) > 32) {
            return null;
        }
        $out .= str_pad($int, 32, "\x00", STR_PAD_LEFT);
    }
    return $out;
}

/** JWT ES256 {"id", "iat", "exp"}; ключ не прочитался или не P-256 — null. */
function aqua_chat_issue($clientId, $pem, $kid, $ttl, $now)
{
    $key = openssl_pkey_get_private($pem);
    if ($key === false) {
        return null;
    }
    $details = openssl_pkey_get_details($key);
    if (!isset($details['ec']['curve_name']) || $details['ec']['curve_name'] !== 'prime256v1') {
        return null;
    }
    $header = ['alg' => 'ES256', 'typ' => 'JWT'];
    if ($kid !== '') {
        $header['kid'] = $kid;
    }
    $payload = ['id' => $clientId, 'iat' => $now, 'exp' => $now + $ttl];
    $input = aqua_chat_b64url(json_encode($header)) . '.' . aqua_chat_b64url(json_encode($payload, JSON_UNESCAPED_UNICODE));
    if (!openssl_sign($input, $der, $key, OPENSSL_ALGO_SHA256)) {
        return null;
    }
    $raw = aqua_chat_der_to_raw($der);
    return $raw === null ? null : $input . '.' . aqua_chat_b64url($raw);
}

function aqua_chat_reply($status, $token)
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo json_encode(['token' => $token]);
}

if (!defined('AQUA_CHAT_TOKEN_LIB')) {
    define('NO_KEEP_STATISTIC', true);
    define('NO_AGENT_STATISTIC', true);
    define('NO_AGENT_CHECK', true);
    define('NOT_CHECK_PERMISSIONS', true);
    define('STOP_STATISTICS', true);
    require $_SERVER['DOCUMENT_ROOT'] . '/bitrix/modules/main/include/prolog_before.php';

    // только GET и только со своей страницы (браузер ставит Sec-Fetch-Site сам; старые браузеры его не шлют)
    $site = isset($_SERVER['HTTP_SEC_FETCH_SITE']) ? $_SERVER['HTTP_SEC_FETCH_SITE'] : 'same-origin';
    if ($_SERVER['REQUEST_METHOD'] !== 'GET' || ($site !== 'same-origin' && $site !== 'none')) {
        aqua_chat_reply(403, null);
        exit;
    }
    global $USER;
    if (!is_object($USER) || !$USER->IsAuthorized()) {
        aqua_chat_reply(401, null);
        exit;
    }
    $clientId = (string) aqua_chat_client_id($USER);
    if ($clientId === '') {
        aqua_chat_reply(401, null);
        exit;
    }
    $pem = @file_get_contents(AQUA_CHAT_KEY_FILE);
    $token = $pem !== false ? aqua_chat_issue($clientId, $pem, AQUA_CHAT_KID, AQUA_CHAT_TTL, time()) : null;
    if ($token === null) {
        error_log('aqua-chat-token: не удалось выпустить токен (ключ не прочитался или не P-256)');
        aqua_chat_reply(500, null);
        exit;
    }
    aqua_chat_reply(200, $token);
}
