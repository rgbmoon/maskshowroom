#!/bin/sh
# Проверяет backup.sh и restore.sh на настоящем PostgreSQL: см. backup-check.yaml. Схему берёт из миграций сайта.
set -eu

TOOLS=$(dirname "$0")
WORK=$(mktemp -d)
MASK_COUNT=40
failures=0

export PGHOST=/run/postgresql PGUSER=maskshowroom PGDATABASE=maskshowroom
export DATA_DIR="$WORK/data" BACKUP_DIR="$WORK/backups" BACKUP_KEEP=10

backup() { sh "$TOOLS/backup.sh" >"$WORK/log" 2>&1; }
restore() { sh "$TOOLS/restore.sh" "$@" >"$WORK/log" 2>&1; }
query() { psql --no-psqlrc --quiet --tuples-only --no-align --set=ON_ERROR_STOP=1 --command="$1"; }
migrate() { cat "$TOOLS"/../migrations/*.sql | psql --no-psqlrc --quiet --set=ON_ERROR_STOP=1 >/dev/null; }

expect() {
  title=$1
  shift
  if "$@"; then
    echo "  да   $title"
  else
    echo "  НЕТ  $title"
    sed 's/^/       /' "$WORK/log"
    failures=$((failures + 1))
  fi
}
refused() { ! "$@"; }

reset_site() {
  dropdb --if-exists --force "$PGDATABASE"
  createdb "$PGDATABASE"
  rm -rf "$DATA_DIR"
  mkdir -p "$DATA_DIR/models" "$DATA_DIR/images"
}

store() {
  printf '%s' "$2" >"$WORK/file"
  stored=$(sha256sum <"$WORK/file" | cut -d ' ' -f 1)
  mv "$WORK/file" "$DATA_DIR/$1/$stored"
}

add_mask() {
  store images "миниатюра $1"
  image=$stored
  store models "лёгкая маска $1"
  light=$stored
  store models "маска $1 $(head -c 60000 /dev/urandom | od -An -tx1)"
  query "
    with model as (
      insert into models (sha256, size_bytes, room_color, preview_sha256, light_sha256, light_size_bytes)
      values ('$stored', 1, '#aabbcc', '$image', '$light', 1)
      returning id
    ) insert into showrooms (title, model_id) select '$1', id from model"
}

# База и файлы одной строкой: одинаковый отпечаток — одинаковый сайт
site() {
  query 'select title, sha256, light_sha256, preview_sha256 from showrooms join models on models.id = model_id order by title' >"$WORK/site"
  query 'select login, password_hash from admin_users' >>"$WORK/site"
  for file in $(query 'select sha256 from models union select light_sha256 from models' | sed 's/^/models\//') \
    $(query 'select preview_sha256 from models' | sed 's/^/images\//'); do
    [ "$(sha256sum <"$DATA_DIR/$file" | cut -d ' ' -f 1)" = "${file##*/}" ] || echo "испорчен $file"
  done >>"$WORK/site"
  sha256sum <"$WORK/site"
}
same_site() { [ "$(site)" = "$1" ]; }
empty_base() { [ "$(query "select count(*) from pg_tables where schemaname = 'public'")" = 0 ]; }
whole_files() {
  for path in "$DATA_DIR"/models/* "$DATA_DIR"/images/*; do
    case $path in *.tmp | *'*') continue ;; esac
    [ "$(sha256sum <"$path" | cut -d ' ' -f 1)" = "${path##*/}" ] || return 1
  done
}

echo 'Запускаю базу'
chown postgres /var/lib/postgresql
install -d -o postgres /run/postgresql
su postgres -c 'initdb --username=maskshowroom --auth=trust --pgdata=/var/lib/postgresql/check >/dev/null 2>&1 &&
  pg_ctl --pgdata=/var/lib/postgresql/check --options="-c listen_addresses=" --log=/var/lib/postgresql/log --wait start >/dev/null'
mkdir -p "$BACKUP_DIR"
# Сети здесь нет, и поиск имени api ждал бы ответа по нескольку секунд
echo 'options timeout:1 attempts:1' >/etc/resolv.conf

echo 'Копия'
reset_site 2>/dev/null
migrate
query "insert into admin_users (login, password_hash) values ('admin', 'hash')"
query "insert into session values ('secret-session', '{}', now())"
for number in $(seq "$MASK_COUNT"); do add_mask "$number"; done
original=$(site)
expect 'снимается' backup
expect 'не содержит сессий' refused grep -rq 'secret-session' "$BACKUP_DIR"
expect 'содержит администратора' grep -rq 'admin' "$BACKUP_DIR"
BACKUP=$(ls "$BACKUP_DIR")
rm "$DATA_DIR/models/$(query 'select sha256 from models limit 1')"
expect 'без одного из файлов не снимается' refused backup
expect 'и ничего после себя не оставляет' [ "$(ls -A "$BACKUP_DIR")" = "$BACKUP" ]

echo 'Восстановление'
reset_site
expect 'на чистый сервер проходит' restore
expect 'и возвращает тот же сайт' same_site "$original"
expect 'таблица сессий есть и пустая' [ "$(query 'select count(*) from session')" = 0 ]
expect 'на непустую базу без флага не идёт' refused restore

# Сайт, который заменяем: своя маска и таблица, которой нет в копии
reset_site
migrate
add_mask 'прежняя'
query 'create table newer (id int)'
previous=$(site)
expect 'с флагом заменяет базу целиком' restore --replace
expect 'и возвращает тот же сайт' same_site "$original"
expect 'лишней таблицы нет' [ "$(query "select to_regclass('newer') is null")" = t ]
expect 'старые файлы на месте' [ "$(ls "$DATA_DIR/models" | wc -l)" -eq $(((MASK_COUNT + 1) * 2)) ]

echo 'Запущенный API'
echo '127.0.0.1 api' >>/etc/hosts
expect 'останавливает до изменений' refused restore --replace
sed '/ api$/d' /etc/hosts >"$WORK/hosts" && cat "$WORK/hosts" >/etc/hosts
reset_site
migrate
add_mask 'прежняя'
previous=$(site)
psql --no-psqlrc --command='select pg_sleep(600)' >/dev/null 2>&1 &
connection=$!
sleep 1
expect 'подключение к базе во время загрузки её отменяет' refused restore --replace
expect 'прежний сайт цел' same_site "$previous"
kill "$connection"
wait "$connection" || true

echo 'Обрыв'
# cp пишет половину файла, и всё восстановление тут же убивают
mkdir "$WORK/bin"
cat >"$WORK/bin/cp" <<'STUB'
#!/bin/sh
[ "$(ls "$DATA_DIR/models" | wc -l)" -lt 5 ] && exec /bin/cp "$@"
head -c 1000 "$1" >"$2"
kill -9 "$PPID"
STUB
chmod +x "$WORK/bin/cp"
interrupt_files() { PATH="$WORK/bin:$PATH" restore "$@"; }

# Копия, загрузка которой не кончается: успеваем оборвать её посередине
SLOW=maskshowroom-2000-01-01T00-00-00Z
cp -r "$BACKUP_DIR/$BACKUP" "$BACKUP_DIR/$SLOW"
echo 'select pg_sleep(60);' >>"$BACKUP_DIR/$SLOW/db.sql"
sha256sum <"$BACKUP_DIR/$SLOW/db.sql" | cut -d ' ' -f 1 >"$BACKUP_DIR/$SLOW/db.sql.sha256"
interrupt_base() {
  restore "$SLOW" "$@" &
  until [ "$(query "select count(*) from pg_stat_activity where query like '%pg_sleep(60)%' and pid <> pg_backend_pid()")" = 1 ]; do
    kill -0 $! 2>/dev/null || return 0
    sleep 0.1
  done
  pkill -9 -f 'restore.sh'
  pkill -9 psql
  # База замечает обрыв за секунду: см. restore.sql
  sleep 2
  wait $!
}

for step in files base; do
  reset_site
  expect "($step) на чистом сервере обрывается" refused "interrupt_$step"
  expect "($step) база осталась пустой" empty_base
  expect "($step) половины файла под настоящим именем нет" whole_files
  expect "($step) повтор проходит без флага" restore "$BACKUP"
  expect "($step) и возвращает тот же сайт" same_site "$original"

  reset_site
  migrate
  add_mask 'прежняя'
  previous=$(site)
  expect "($step) при замене обрывается" refused "interrupt_$step" --replace
  expect "($step) прежний сайт цел" same_site "$previous"
  expect "($step) повтор с флагом проходит" restore "$BACKUP" --replace
  expect "($step) и возвращает сайт из копии" same_site "$original"
done
rm -rf "$BACKUP_DIR/$SLOW"

echo 'Нехватка места и прав'
reset_site
rm -rf "$DATA_DIR"
DATA_DIR=/small
expect 'место кончилось при восстановлении — отказ' refused restore
expect 'база осталась пустой' empty_base
DATA_DIR="$WORK/data"
reset_site
restore
rm -rf /small/*
BACKUP_DIR=/small
expect 'место кончилось при копии — отказ' refused backup
expect 'и ничего после себя не оставляет' [ -z "$(ls -A /small)" ]
BACKUP_DIR=/proc
expect 'в каталог нельзя писать — отказ' refused backup

[ "$failures" = 0 ] || { echo "Не прошло: $failures"; exit 1; }
echo 'Всё прошло'
