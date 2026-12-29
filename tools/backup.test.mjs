// Решения копии и восстановления без Docker: настоящие скрипты, а команды базы и сети — подставные.
// То же на настоящем PostgreSQL проверяет tools/backup-check.sh.

import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { access, chmod, mkdir, mkdtemp, readdir, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, beforeEach, describe, it } from 'node:test'

const TOOLS = import.meta.dirname
const MODEL = 'модель'
const LIGHT_MODEL = 'лёгкая модель'
const PREVIEW = 'миниатюра'
const NULL = '\\N'

const sha256 = (data) => createHash('sha256').update(data).digest('hex')
const exists = (file) =>
  access(file).then(
    () => true,
    () => false
  )

const createDump = (rows, lastColumn = 'light_sha256') =>
  [
    `COPY public.models (id, sha256, size_bytes, preview_sha256, cutout_sha256, ${lastColumn}) FROM stdin;`,
    ...rows.map((row, index) => [index, ...row].join('\t')),
    '\\.',
    // Название маски не должно сойти за начало таблицы или за ссылку на файл
    'COPY public.showrooms (title, id) FROM stdin;',
    'COPY public.fake (sha256) FROM stdin;\t1',
    '\\.',
    '',
  ].join('\n')

const DUMP = createDump([[sha256(MODEL), 1, sha256(PREVIEW), NULL, sha256(LIGHT_MODEL)]])

const dirs = []
let root

const at = (...parts) => path.join(root, ...parts)

const write = async (file, data) => {
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, data)
}

const command = async (name, body) => {
  await write(at('bin', name), `#!/bin/sh\n${body}\n`)
  await chmod(at('bin', name), 0o755)
}

const run = (script, args = [], env = {}) =>
  new Promise((resolve, reject) => {
    const child = spawn('sh', [path.join(TOOLS, script), ...args], {
      env: {
        PATH: `${at('bin')}:${process.env.PATH}`,
        ROOT: root,
        DATA_DIR: at('data'),
        BACKUP_DIR: at('backups'),
        BACKUP_KEEP: '3',
        ...env,
      },
    })
    let output = ''

    child.stdout.on('data', (chunk) => (output += chunk))
    child.stderr.on('data', (chunk) => (output += chunk))
    child.on('error', reject)
    child.on('close', (code) => resolve({ code, output }))
  })

const listCopies = async () => (await readdir(at('backups'))).sort()

const createCopy = async (name, dump = DUMP) => {
  await write(at('backups', name, 'db.sql'), dump)
  await write(at('backups', name, 'db.sql.sha256'), `${sha256(dump)}\n`)
  await write(at('backups', name, 'models', sha256(MODEL)), MODEL)
  await write(at('backups', name, 'models', sha256(LIGHT_MODEL)), LIGHT_MODEL)
  await write(at('backups', name, 'images', sha256(PREVIEW)), PREVIEW)
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'backup-'))
  dirs.push(root)
  await mkdir(at('backups'))
  await write(at('data', 'models', sha256(MODEL)), MODEL)
  await write(at('data', 'models', sha256(LIGHT_MODEL)), LIGHT_MODEL)
  await write(at('data', 'images', sha256(PREVIEW)), PREVIEW)
  await write(at('dump.sql'), DUMP)
  await command('pg_dump', 'for last; do :; done; cat "$ROOT/dump.sql" >"${last#--file=}"')
  // Счётчик таблиц — в файле tables, а загрузка копии оставляет след в loaded
  await command('psql', 'case "$*" in *single-transaction*) touch "$ROOT/loaded" ;; *) cat "$ROOT/tables" ;; esac')
  await command('getent', 'exit 2')
  await command('sync', ':')
  await command('sleep', ':')
  // Сменить владельца файла может только root
  await command('chown', ':')
  await writeFile(at('tables'), '0\n')
})

after(() => Promise.all(dirs.map((dir) => rm(dir, { recursive: true, force: true }))))

describe('копия', () => {
  it('содержит базу и файлы, на которые она ссылается, и закрыта от чужих', async () => {
    await write(at('data', 'models', sha256('брошенная')), 'брошенная')

    const { code, output } = await run('backup.sh')
    const [name, ...others] = await listCopies()

    assert.equal(code, 0, output)
    assert.deepEqual(others, [])
    assert.match(name, /^maskshowroom-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\dZ$/)
    assert.equal(await readFile(at('backups', name, 'db.sql'), 'utf8'), DUMP)
    assert.deepEqual((await readdir(at('backups', name, 'models'))).sort(), [sha256(MODEL), sha256(LIGHT_MODEL)].sort())
    assert.deepEqual(await readdir(at('backups', name, 'images')), [sha256(PREVIEW)])
    assert.equal((await stat(at('backups', name))).mode & 0o777, 0o700)
    assert.equal((await stat(at('backups', name, 'db.sql'))).mode & 0o777, 0o600)
  })

  it('берёт новый снимок, если файл удалили во время копирования', async () => {
    const fresh = 'новая миниатюра'

    await write(at('fresh.sql'), createDump([[sha256(MODEL), 1, sha256(fresh), NULL, NULL]]))
    // Сразу после первого снимка миниатюру заменили
    await command(
      'pg_dump',
      `for last; do :; done
       cat "$ROOT/dump.sql" >"\${last#--file=}"
       if [ -f "$ROOT/fresh.sql" ]; then
         mv "$ROOT/fresh.sql" "$ROOT/dump.sql"
         mv "$DATA_DIR/images/${sha256(PREVIEW)}" "$DATA_DIR/images/${sha256(fresh)}"
         printf '%s' '${fresh}' >"$DATA_DIR/images/${sha256(fresh)}"
       fi`
    )

    const { code, output } = await run('backup.sh')
    const [name] = await listCopies()

    assert.equal(code, 0, output)
    assert.deepEqual(await readdir(at('backups', name, 'images')), [sha256(fresh)])
  })

  it('оставляет последние N, а свежую — даже при отставших часах', async () => {
    const old = ['01', '02', '03', '04'].map((day) => `maskshowroom-2999-01-${day}T00-00-00Z`)
    for (const name of old) await createCopy(name)
    await write(at('backups', 'notes.txt'), 'чужой файл')

    const { code, output } = await run('backup.sh')
    const names = await listCopies()

    assert.equal(code, 0, output)
    assert.equal(names.length, 4)
    assert.match(names[0], /^maskshowroom-2\d{3}-/)
    assert.deepEqual(names.slice(1), [...old.slice(2), 'notes.txt'])
  })

  for (const [reason, prepare] of [
    ['база не выгрузилась', () => command('pg_dump', 'exit 1')],
    ['в базе нет таблицы моделей', () => writeFile(at('dump.sql'), 'SELECT 1;\n')],
    ['файла из базы на сайте нет', () => rm(at('data', 'models', sha256(MODEL)))],
    ['лёгкой версии на сайте нет', () => rm(at('data', 'models', sha256(LIGHT_MODEL)))],
    ['в базе есть файлы, о которых копия не знает', () => writeFile(at('dump.sql'), createDump([], 'sound_sha256'))],
    ['файл на сайте испорчен', () => writeFile(at('data', 'models', sha256(MODEL)), 'порча')],
  ]) {
    it(`не появляется и не вытесняет старую, если ${reason}`, async () => {
      const old = 'maskshowroom-2001-01-01T00-00-00Z'
      await createCopy(old)
      await prepare()

      const { code } = await run('backup.sh', [], { BACKUP_KEEP: '1' })

      assert.notEqual(code, 0)
      assert.deepEqual(await listCopies(), [old])
    })
  }

  for (const keep of ['0', '-1', 'все', '']) {
    it(`отвергает BACKUP_KEEP="${keep}"`, async () => {
      const { code, output } = await run('backup.sh', [], { BACKUP_KEEP: keep })

      assert.notEqual(code, 0)
      assert.match(output, /BACKUP_KEEP/)
      assert.deepEqual(await listCopies(), [])
    })
  }

  it('убирает остатки прошлых обрывов, но не трогает копию, которая идёт рядом', async () => {
    await createCopy('.partial-old')
    await createCopy('.partial-running')
    await utimes(at('backups', '.partial-old'), 0, 0)

    const { code, output } = await run('backup.sh')

    assert.equal(code, 0, output)
    assert.equal((await listCopies())[0], '.partial-running')
    assert.equal((await listCopies()).length, 2)
  })
})

describe('восстановление', () => {
  const NAME = 'maskshowroom-2026-01-02T00-00-00Z'
  const model = () => at('data', 'models', sha256(MODEL))

  beforeEach(async () => {
    await rm(at('data'), { recursive: true })
    await mkdir(at('data'))
    await createCopy('maskshowroom-2026-01-01T00-00-00Z', createDump([]))
    await createCopy(NAME)
  })

  const assertUntouched = async () => {
    assert.deepEqual(await readdir(at('data')), [])
    assert.equal(await exists(at('loaded')), false)
  }

  it('без имени берёт последнюю готовую копию', async () => {
    await createCopy('.partial-maskshowroom-2026-01-03T00-00-00Z')

    const { code, output } = await run('restore.sh')

    assert.equal(code, 0, output)
    assert.match(output, new RegExp(NAME))
    assert.equal(await readFile(model(), 'utf8'), MODEL)
    assert.equal(await exists(at('loaded')), true)
  })

  it('испорченный файл с тем же именем заменяет, лишние не удаляет', async () => {
    const extra = at('data', 'models', sha256('лишняя'))
    await write(model(), 'половина')
    await write(extra, 'лишняя')

    const { code, output } = await run('restore.sh', [NAME])

    assert.equal(code, 0, output)
    assert.equal(await readFile(model(), 'utf8'), MODEL)
    assert.equal(await exists(extra), true)
  })

  it('на непустую базу — только с --replace', async () => {
    await writeFile(at('tables'), '5\n')

    const refused = await run('restore.sh', [NAME])

    assert.notEqual(refused.code, 0)
    assert.match(refused.output, /--replace/)
    await assertUntouched()

    const replaced = await run('restore.sh', [NAME, '--replace'])

    assert.equal(replaced.code, 0, replaced.output)
    assert.equal(await exists(at('loaded')), true)
  })

  for (const [reason, prepare] of [
    ['работает API', () => command('getent', 'exit 0')],
    ['база не отвечает', () => command('psql', 'exit 2')],
    ['повреждена база', () => writeFile(at('backups', NAME, 'db.sql'), DUMP.slice(0, -10))],
    ['повреждён файл', () => writeFile(at('backups', NAME, 'models', sha256(MODEL)), 'порча')],
    ['нет файла, на который ссылается база', () => rm(at('backups', NAME, 'images', sha256(PREVIEW)))],
    ['нет контрольной суммы базы', () => rm(at('backups', NAME, 'db.sql.sha256'))],
  ]) {
    it(`ничего не меняет, если ${reason}`, async () => {
      await prepare()

      const { code } = await run('restore.sh', [NAME, '--replace'])

      assert.notEqual(code, 0)
      await assertUntouched()
    })
  }

  for (const name of ['../backups', '.partial-x', 'maskshowroom-2000-01-01T00-00-00Z', '--force']) {
    it(`отвергает имя «${name}»`, async () => {
      assert.notEqual((await run('restore.sh', [name])).code, 0)
      await assertUntouched()
    })
  }

  it('не загружает базу, если файл не скопировался', async () => {
    await command('cp', 'printf half >"$2"; exit 1')

    const { code } = await run('restore.sh', [NAME])

    assert.notEqual(code, 0)
    assert.equal(await exists(at('loaded')), false)
    assert.deepEqual(await readdir(at('data', 'models')), [])
  })
})
