#!/bin/sh
# Резервная копия работающего сайта: docker compose run --rm backup
#
# Сначала снимок базы, потом файлы из этого снимка. Пока они копируются, замена миниатюры или уборка могут удалить старый
# файл. Тогда снимок устарел, и мы берём новый: сайт при этом не ждёт, а в копии база и файлы всегда относятся друг к другу.
set -eu
umask 077

. "$(dirname "$0")/backup-lib.sh"

ATTEMPTS=5

case $BACKUP_KEEP in
  '' | 0* | *[!0-9]*) fail 'BACKUP_KEEP — сколько последних копий хранить, целое число от 1' ;;
esac

name="maskshowroom-$(date -u +%Y-%m-%dT%H-%M-%SZ)"
partial="$BACKUP_DIR/.partial-$name-$$"

[ ! -e "$BACKUP_DIR/$name" ] || fail "копия $name уже есть"
mkdir "$partial" || fail 'нельзя писать в каталог копий: проверьте BACKUP_DIR, права и свободное место'
# Обрыв без права на уборку (kill -9, питание) оставит только каталог .partial-*: за копию его никто не примет
trap '[ -z "$partial" ] || rm -rf "$partial"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
mkdir "$partial/models" "$partial/images"

missing=''

# Возвращает 1, если файла из снимка на сайте уже нет
copy_snapshot() {
  pg_dump --no-owner --no-privileges --exclude-table-data=public.session --file="$partial/db.sql" ||
    fail 'база не выгружена'
  sha256_of "$partial/db.sql" >"$partial/db.sql.sha256" || fail 'не записана контрольная сумма базы'
  references=$(list_references "$partial/db.sql") || fail 'в выгрузке базы нет таблицы моделей'

  # По алфавиту images/ раньше models/: миниатюры могут заменить в любой миг, и они не должны ждать больших моделей
  for reference in $(echo "$references" | sort -u); do
    [ ! -f "$partial/$reference" ] || continue
    if [ -e "$DATA_DIR/$reference" ] && cp "$DATA_DIR/$reference" "$partial/$reference"; then continue; fi
    [ ! -e "$DATA_DIR/$reference" ] || fail "файл $reference не скопирован"
    missing=$reference
    return 1
  done
}

attempt=1
until copy_snapshot; do
  [ "$attempt" -lt "$ATTEMPTS" ] || fail "база ссылается на файл, которого на сайте нет: $missing. Попыток: $ATTEMPTS"
  attempt=$((attempt + 1))
  echo 'Файлы сайта изменились во время копирования, беру новый снимок'
  sleep 1
done

verify_copy "$partial" || fail 'копия не прошла проверку'

# Копия принадлежит владельцу каталога копий, а не root: ему её и забирать с сервера
chown -R "$(ls -ldn "$BACKUP_DIR" | awk '{ print $3 ":" $4 }')" "$partial" || fail 'не назначен владелец копии'
# Без этого при отключении питания готовое имя могло бы достаться недописанным файлам
sync
mv "$partial" "$BACKUP_DIR/$name" || fail 'готовая копия не переименована'
partial=''
echo "Копия готова: $name, $(du -sh "$BACKUP_DIR/$name" | cut -f 1)"

# Только что сделанную копию не удаляем, даже если часы сервера отстали и по имени она не последняя
list_copies "$BACKUP_DIR" | grep -vxF "$name" | sort -r | tail -n "+$BACKUP_KEEP" | while read -r expired; do
  # Наполовину удалённая копия тоже не должна выглядеть готовой
  mv "$BACKUP_DIR/$expired" "$BACKUP_DIR/.partial-$expired-$$" || exit 1
  rm -rf "$BACKUP_DIR/.partial-$expired-$$" || exit 1
  echo "Старая копия удалена: $expired"
done || fail 'новая копия готова, но старые удалить не удалось'

# Остатки оборванных запусков. Свежие не трогаем: рядом может идти другая копия
find "$BACKUP_DIR" -maxdepth 1 -name '.partial-*' -mmin +1440 -exec rm -rf {} + ||
  fail 'новая копия готова, но остатки прошлых запусков удалить не удалось'
