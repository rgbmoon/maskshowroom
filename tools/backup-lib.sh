# Общее для backup.sh и restore.sh: устройство копии и её проверка. Работает в любом POSIX sh.
#
# Копия — каталог maskshowroom-<время UTC>:
#   db.sql, db.sql.sha256    база без содержимого таблицы сессий
#   models/, images/         файлы, на которые она ссылается; имя файла — sha256 содержимого

fail() {
  echo "Ошибка: $1" >&2
  exit 1
}

sha256_of() {
  sha256sum <"$1" | cut -d ' ' -f 1
}

# Готовые копии, от старых к новым: время в имени записано так, что порядок по алфавиту совпадает с порядком по времени
list_copies() {
  for path in "$1"/maskshowroom-????-??-??T??-??-??Z; do
    [ ! -d "$path" ] || echo "${path##*/}"
  done | sort
}

# Файлы, на которые ссылается выгрузка. Читаем саму выгрузку, а не базу: иначе список и копия могли бы относиться к разным
# моментам. Нет таблицы моделей — это не наша база. Незнакомая колонка *sha256 — ошибка: база уже хранит файлы, о которых
# копия не знает, и без них она была бы неполной
list_references() {
  awk -F '\t' '
    !inside && /^COPY / {
      split("", directories)
      columns = $0
      sub(/^[^(]*\(/, "", columns)
      sub(/\) FROM stdin;$/, "", columns)
      count = split(columns, names, ", ")
      for (i = 1; i <= count; i++) {
        if (names[i] ~ /^(light_)?sha256$/) directories[i] = "models"
        else if (names[i] ~ /^(preview|cutout)_sha256$/) directories[i] = "images"
        else if (names[i] ~ /sha256$/) {
          print "Копия не знает, где лежат файлы колонки " names[i] ": допишите её в tools/backup-lib.sh" >"/dev/stderr"
          broken = 1
        }
        if (names[i] == "sha256" && /^COPY public\.models /) found = 1
      }
      inside = 1
      next
    }
    inside && $0 == "\\." { inside = 0; next }
    inside {
      for (i in directories) {
        if ($i == "\\N") continue
        if (length($i) != 64 || $i ~ /[^0-9a-f]/) broken = 1
        print directories[i] "/" $i
      }
    }
    END { exit !found || inside || broken }
  ' "$1"
}

# Цела ли копия. Внешний список не нужен: имена файлов — их контрольные суммы
verify_copy() {
  if [ ! -f "$1/db.sql" ] || [ ! -f "$1/db.sql.sha256" ]; then
    echo "В копии нет базы" >&2
    return 1
  fi
  if [ "$(sha256_of "$1/db.sql")" != "$(cat "$1/db.sql.sha256")" ]; then
    echo "База в копии повреждена: не сходится контрольная сумма" >&2
    return 1
  fi
  if ! verified=$(list_references "$1/db.sql"); then
    echo "В выгрузке базы нет таблицы моделей, или она записана не так, как ожидалось" >&2
    return 1
  fi

  for path in "$1"/models/* "$1"/images/*; do
    [ -e "$path" ] || continue
    if [ "$(sha256_of "$path")" != "${path##*/}" ]; then
      echo "Файл повреждён: ${path#"$1"/}" >&2
      return 1
    fi
  done

  for reference in $verified; do
    if [ ! -f "$1/$reference" ]; then
      echo "В копии нет файла, на который ссылается база: $reference" >&2
      return 1
    fi
  done
}
