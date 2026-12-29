#!/bin/sh
# Восстановление из копии при остановленном API: docker compose run --rm restore [имя копии] [--replace]
#
# Порядок: проверка копии, файлы, база. База меняется последней и одной транзакцией. Обрыв в любом месте оставляет её
# прежней: на чистом сервере команду можно повторить, а при замене старый сайт остаётся рабочим.
set -eu
umask 022

TOOLS=$(dirname "$0")
. "$TOOLS/backup-lib.sh"

# Пользователь node, под которым работает API
OWNER=1000:1000

name=''
replace=no

for argument in "$@"; do
  case $argument in
    --replace) replace=yes ;;
    -*) fail "неизвестный флаг $argument. Запуск: restore [имя копии] [--replace]" ;;
    *) name=$argument ;;
  esac
done

# Docker отвечает на имя сервиса, только пока его контейнер запущен
is_api_running() {
  getent hosts api >/dev/null
}

refuse_if_api_running() {
  ! is_api_running || fail 'API запущен. Остановите его: docker compose stop api'
}

[ -n "$name" ] || name=$(list_copies "$BACKUP_DIR" | tail -n 1)
[ -n "$name" ] || fail 'в каталоге копий нет ни одной готовой копии'
case $name in
  .* | */*) fail 'нужно имя готовой копии, например maskshowroom-2026-01-31T04-00-00Z' ;;
esac
copy="$BACKUP_DIR/$name"
[ -d "$copy" ] || fail "копии $name нет"

refuse_if_api_running
tables=$(psql --no-psqlrc --quiet --tuples-only --no-align --command="
  select count(*) from pg_tables where schemaname not in ('pg_catalog', 'information_schema')") ||
  fail 'база не отвечает'
[ "$tables" = 0 ] || [ "$replace" = yes ] ||
  fail 'база не пустая, ничего не изменено. Чтобы заменить её копией, добавьте --replace'

echo "Проверяю копию $name"
verify_copy "$copy" || fail 'копия не годится, ничего не изменено'
references=$(list_references "$copy/db.sql")

mkdir -p "$DATA_DIR/models" "$DATA_DIR/images"
chown "$OWNER" "$DATA_DIR" "$DATA_DIR/models" "$DATA_DIR/images"

echo 'Копирую файлы'
# Сначала все файлы под временными именами, потом sync и настоящие имена: половины файла под настоящим именем не бывает
# даже при отключении питания. Остатки обрыва заменит повтор команды, а брошенные API удалит сам: он узнаёт их по .tmp
copied=''
for reference in $references; do
  target="$DATA_DIR/$reference"

  if [ -f "$target" ] && [ "$(sha256_of "$target")" = "${target##*/}" ]; then
    # Уборка удаляет только старые файлы без записей: со свежим временем файл дождётся своей записи
    touch "$target"
    continue
  fi

  temporary="$target.restore.tmp"
  if ! cp "$copy/$reference" "$temporary" || [ "$(sha256_of "$temporary")" != "${target##*/}" ]; then
    rm -f "$temporary"
    fail "файл $reference не скопирован. База не изменена, команду можно повторить"
  fi
  chown "$OWNER" "$temporary"
  copied="$copied $target"
done
sync
for target in $copied; do
  mv -f "$target.restore.tmp" "$target"
done
sync

echo 'Загружаю базу'
refuse_if_api_running
psql --no-psqlrc --quiet --set=ON_ERROR_STOP=1 --set="replace=$replace" --single-transaction \
  --file="$TOOLS/restore.sql" --file="$copy/db.sql" >/dev/null ||
  fail 'база не загружена и осталась прежней, команду можно повторить'

! is_api_running || fail 'во время восстановления запустили API. Остановите его и повторите команду с --replace'

echo 'Готово. Запустите сайт: docker compose up -d'
