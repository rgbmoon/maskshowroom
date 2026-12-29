-- Освобождает базу перед загрузкой копии. Идёт в одной транзакции с ней, см. restore.sh.
-- Условия проверяются и здесь: пока копировались файлы, сайт могли запустить.

\set VERBOSITY terse
set lock_timeout = '30s';
set client_min_messages = warning;
-- Команду оборвали: база замечает это за секунду, откатывает загрузку и не мешает повтору
set client_connection_check_interval = '1s';
select set_config('restore.replace', :'replace', true);

do $$
declare
  schema_name text;
begin
  if exists (
    select from pg_stat_activity
    where datname = current_database() and backend_type = 'client backend' and pid <> pg_backend_pid()
  ) then
    raise exception 'к базе кто-то подключён: остановите API и повторите';
  end if;

  if current_setting('restore.replace') <> 'yes'
    and exists (select from pg_tables where schemaname not in ('pg_catalog', 'information_schema'))
  then
    raise exception 'база уже не пустая';
  end if;

  -- Схемы целиком, а не таблицы из копии: в базе новой версии могут быть и другие
  for schema_name in select nspname from pg_namespace where nspname !~ '^pg_' and nspname <> 'information_schema' loop
    execute format('drop schema %I cascade', schema_name);
  end loop;
end
$$;

create schema public authorization pg_database_owner;
grant usage on schema public to public;
