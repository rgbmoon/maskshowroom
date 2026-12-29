#!/bin/sh
# Проверяет секреты сервера до запуска базы: значения из .env.example здесь работать не должны. Самих значений не печатает.
set -u

failed=0

fail() {
  echo "Ошибка в .env: $1" >&2
  failed=1
}

case $POSTGRES_PASSWORD in
  *change-me*) fail 'POSTGRES_PASSWORD взят из примера, придумайте свой' ;;
  # Пароль попадает в адрес подключения: другие знаки его сломают
  *[!A-Za-z0-9_-]*) fail 'в POSTGRES_PASSWORD допустимы только буквы, цифры, «-» и «_»' ;;
esac
[ "${#POSTGRES_PASSWORD}" -ge 16 ] || fail 'POSTGRES_PASSWORD короче 16 знаков'

case $SESSION_SECRET in
  *change-me*) fail 'SESSION_SECRET взят из примера, придумайте свой' ;;
esac
[ "${#SESSION_SECRET}" -ge 32 ] || fail 'SESSION_SECRET короче 32 знаков'

case $SITE_ADDRESS in
  # Со схемой http:// Caddy не включил бы HTTPS, а с портом слушал бы закрытый порт
  *[!A-Za-z0-9.-]*) fail 'SITE_ADDRESS — это только домен: example.com, без https://, порта и пробелов' ;;
esac

exit "$failed"
