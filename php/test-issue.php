<?php
// Проверка выпуска без Битрикса: php test-issue.php <private.pem> <client_id> — печатает токен (для проверки ботом).
define('AQUA_CHAT_TOKEN_LIB', true);
require __DIR__ . '/aqua-chat-token.php';
$token = aqua_chat_issue($argv[2], file_get_contents($argv[1]), $argv[3] ?? '', 3600, time());
if ($token === null) {
    fwrite(STDERR, "не выпущен\n");
    exit(1);
}
echo $token, "\n";
