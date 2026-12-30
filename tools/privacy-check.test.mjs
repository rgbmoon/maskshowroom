// Запуск: node --test tools/
// Опасные значения собираются из частей: иначе проверка нашла бы их в этом файле.

import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { copyFile, cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, describe, it } from 'node:test'

const ROOT = path.join(import.meta.dirname, '..')
const SAFE_EMAIL = 'dev@users.noreply.github.com'
const REAL_EMAIL = ['someone', 'mail.com'].join('@')
const HOME_PATH = ['', 'Users', 'someone', 'secret'].join('/')
const SHA_ZERO = '0'.repeat(40)

// Под хуком git передаёт GIT_DIR и GIT_INDEX_FILE: временные репозитории их видеть не должны
const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')))
const env = { ...cleanEnv, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' }

const run = (cwd, command, args, input = '') =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env })
    let output = ''

    child.stdout.on('data', (chunk) => (output += chunk))
    child.stderr.on('data', (chunk) => (output += chunk))
    child.on('error', reject)
    child.on('close', (code) => resolve({ code, output }))
    child.stdin.on('error', () => {})
    child.stdin.end(input)
  })

const dirs = []

after(() => Promise.all(dirs.map((dir) => rm(dir, { recursive: true, force: true }))))

const createRepo = async ({ email = SAFE_EMAIL, name = 'dev', withHooks = false } = {}) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'privacy-check-'))
  const git = (...args) => run(dir, 'git', args)
  const check = (args, input) => run(dir, 'node', ['tools/privacy-check.mjs', ...args], input)
  const write = async (file, data) => {
    await mkdir(path.dirname(path.join(dir, file)), { recursive: true })
    await writeFile(path.join(dir, file), data)
  }

  dirs.push(dir)
  await git('init', '-q', '-b', 'main')
  await git('config', 'user.name', name)
  await git('config', 'user.email', email)
  await mkdir(path.join(dir, 'tools'))
  await copyFile(path.join(ROOT, 'tools/privacy-check.mjs'), path.join(dir, 'tools/privacy-check.mjs'))
  await copyFile(path.join(ROOT, '.gitignore'), path.join(dir, '.gitignore'))
  await write('privacy-terms.local', '# комментарий\nSecret Band\nиванов*\n')

  if (withHooks) {
    await cp(path.join(ROOT, '.githooks'), path.join(dir, '.githooks'), { recursive: true })
    await git('config', 'core.hooksPath', '.githooks')
  }

  return { dir, git, check, write }
}

const assertFound = ({ code, output }, rule) => {
  assert.equal(code, 1, output)
  assert.match(output, new RegExp(`\\[${rule}\\]`))
}

const assertClean = ({ code, output }) => assert.equal(code, 0, output)

describe('privacy-check', { concurrency: 4 }, () => {
  const dangerous = [
    ['email', REAL_EMAIL],
    ['home-path', HOME_PATH],
    ['home-path', ['C:', 'Users', 'someone'].join('\\')],
    ['phone', ['+7 900', '123-45-67'].join(' ')],
    ['public-ip', [93, 184, 215, 14].join('.')],
    ['private-key', ['-----BEGIN OPENSSH', 'PRIVATE KEY-----'].join(' ')],
    ['token', ['ghp', 'a1B2'.repeat(9)].join('_')],
    ['url-password', ['postgres://app', 'hunter2@db:5432/app'].join(':')],
    ['private-term', 'ссылка на secret-band'],
    ['private-term', 'SecretBand'],
    ['private-term', 'сказал Иванову'],
  ]

  it('находит личные данные в тексте и не печатает их', async () => {
    const { check } = await createRepo()

    await Promise.all(
      dangerous.map(async ([rule, value]) => {
        const result = await check(['--stdin'], `первая строка\n${value}\n`)

        assertFound(result, rule)
        assert.ok(!result.output.includes(value), 'значение попало в отчёт')
        assert.match(result.output, /текст:2/)
      })
    )
  })

  it('пропускает заглушки, локальные адреса и версии пакетов', async () => {
    const { check } = await createRepo()
    const text = [
      'user@example.com',
      `Co-Authored-By: Agent <${['noreply', 'anthropic.com'].join('@')}>`,
      '/Users/<name>/project /home/node/app https://example.com/home/page',
      '127.0.0.1 0.0.0.0 192.168.0.10 203.0.113.7',
      'postgres://app:${DB_PASSWORD}@db:5432/app',
      'three@0.188.0 actions/checkout@v5 icon@2x.png 2026-12-28T10:00:00+03:00',
      'Secretbandage',
    ].join('\n')

    assertClean(await check(['--stdin'], text))
  })

  it('--staged читает версию из индекса, а не с диска', async () => {
    const { check, git, write } = await createRepo()

    await write('notes.md', REAL_EMAIL)
    await git('add', '.')
    await write('notes.md', 'чисто')

    assertFound(await check(['--staged']), 'email')
    assertClean(await check(['--all']))
  })

  it('--staged ловит файлы, добавленные в обход .gitignore', async () => {
    const { check, git, write } = await createRepo()

    await write('.env', 'PORT=1')
    await write('mask.glb', 'glTF')
    await write('ROADMAP.md', 'план')
    await write('tests/fixtures/cube.glb', 'glTF')
    await git('add', '-f', '.env', 'mask.glb', 'ROADMAP.md', 'tests')

    const result = await check(['--staged'])

    assertFound(result, 'env-file')
    assertFound(result, 'model-file')
    assertFound(result, 'local-file')
    assert.ok(!result.output.includes('cube.glb'), result.output)
  })

  it('пропускает модели своей фигуры, но не модели рядом с ними', async () => {
    const { check, git, write } = await createRepo()
    const add = async (file) => {
      await write(file, 'glTF')
      await git('add', '-f', file)
    }

    await add('apps/web/src/assets/figure/figure.glb')
    assertClean(await check(['--staged']))

    const outside = [
      'apps/web/src/assets/mask.glb',
      'apps/web/src/assets/figure/masks/mask.glb',
      'apps/web/src/assets/figure/figure.blend',
      'design/apps/web/src/assets/figure/mask.glb',
    ]
    for (const file of outside) await add(file)

    const result = await check(['--staged'])

    assertFound(result, 'model-file')
    for (const file of outside) assert.ok(result.output.includes(file), result.output)
    assert.ok(!result.output.includes('figure/figure.glb'), result.output)
  })

  it('узнаёт модель маски без расширения, чужую копию базы и архив', async () => {
    const { dir, check, git, write } = await createRepo()
    const demo = 'demo/maskshowroom-2026-12-30T17-42-22Z'
    const known = '8a73df6b92414d6e8fb601a0790b5b200b5e492ee1d4406c33cc18ec01d04417'

    await cp(path.join(ROOT, demo, 'models', known), path.join(dir, demo, 'models', known), {
      recursive: true,
    })
    await git('add', '-f', 'demo')
    assertClean(await check(['--staged']))

    const model = Buffer.concat([Buffer.from('glTF'), Buffer.from([2, 0, 0, 0])])
    await write(`${demo}/models/${'a'.repeat(64)}`, model)
    await write('docs/notes', model)
    await write('demo/maskshowroom-2027-01-01T00-00-00Z/db.sql', 'select 1')
    await write('masks.zip', 'PK')
    await git('add', '-f', 'demo', 'docs', 'masks.zip')

    const result = await check(['--staged'])

    for (const rule of ['model-file', 'demo-file', 'archive-file']) assertFound(result, rule)
    for (const file of ['docs/notes', 'a'.repeat(64)]) assert.ok(result.output.includes(file), result.output)
    assert.ok(!result.output.includes(known), result.output)
  })

  it('не видит масок в masks.local: git их не берёт', async () => {
    const { check, git, write } = await createRepo()

    await write('masks.local/mask.glb', 'glTF')
    await git('add', '-A')
    assert.ok(!(await git('ls-files')).output.includes('masks.local'))

    await git('add', '-f', 'masks.local/mask.glb')
    assertFound(await check(['--staged']), 'local-file')
  })

  it('проверяет имена файлов, метаданные бинарных файлов и EXIF', async () => {
    const { check, write } = await createRepo()

    await write('docs/secret-band.md', 'чисто')
    await write('model.bin', Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from(`author ${HOME_PATH}`)]))
    await write('photo.jpg', Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 8]), Buffer.from('Exif\0\0')]))

    const result = await check(['--all'])

    assertFound(result, 'private-term')
    assertFound(result, 'home-path')
    assertFound(result, 'image-exif')
  })

  it('без файла личных слов предупреждает, а в git worktree берёт его из основной папки', async () => {
    const { check, dir, git } = await createRepo()
    const tree = `${dir}-tree`

    dirs.push(tree)
    await git('add', '.')
    await git('commit', '-qm', 'init')
    await git('worktree', 'add', '-q', tree)

    assertFound(await run(tree, 'node', ['tools/privacy-check.mjs', '--stdin'], 'secret band'), 'private-term')

    await rm(path.join(dir, 'privacy-terms.local'))

    const result = await check(['--stdin'], 'secret band')

    assertClean(result)
    assert.match(result.output, /не проверяются/)
  })

  it('--push находит данные, удалённые следующим коммитом, и почту автора', async () => {
    const { check, git, write } = await createRepo()

    await write('notes.md', REAL_EMAIL)
    await git('add', '.')
    await git('commit', '-qm', 'first')

    const { output: base } = await git('rev-parse', 'HEAD')

    await write('notes.md', 'чисто')
    await git('add', '.')
    await git('commit', '-qm', 'second')

    const { output: head } = await git('rev-parse', 'HEAD')
    const refs = (remote) => `refs/heads/main ${head.trim()} refs/heads/main ${remote.trim()}\n`

    assertFound(await check(['--push'], refs(SHA_ZERO)), 'email')
    assertClean(await check(['--push'], refs(base)))

    await git('config', 'user.email', REAL_EMAIL)
    await git('commit', '-q', '--allow-empty', '-m', 'third')

    const { output: last } = await git('rev-parse', 'HEAD')

    assertFound(await check(['--push'], `refs/heads/main ${last.trim()} refs/heads/main ${base.trim()}\n`), 'identity')
  })

  it('неизвестный режим и пустой вызов — ошибка, а не «чисто»', async () => {
    const { check } = await createRepo()

    assert.equal((await check([])).code, 2)
    assert.equal((await check(['--stagd'])).code, 2)
    assert.equal((await check(['--message'])).code, 2)
  })
})

describe('хуки git', { concurrency: 4 }, () => {
  it('пропускают чистый коммит', async () => {
    const { git, write } = await createRepo({ withHooks: true })

    await write('readme.txt', 'чисто')
    await git('add', '.')

    assertClean(await git('commit', '-m', 'add readme'))
  })

  it('останавливают коммит с личной почтой автора', async () => {
    const { git } = await createRepo({ withHooks: true, email: REAL_EMAIL })

    await git('add', '.')
    assertFound(await git('commit', '-m', 'add files'), 'identity')
  })

  it('останавливают коммит с личными данными в сообщении', async () => {
    const { git } = await createRepo({ withHooks: true })

    await git('add', '.')
    assertFound(await git('commit', '-m', 'add secret band'), 'private-term')
  })

  it('останавливают пуш коммита, сделанного в обход проверки', async () => {
    const { dir, git, write } = await createRepo({ withHooks: true })
    const remote = `${dir}-remote`

    dirs.push(remote)
    await run(dir, 'git', ['init', '-q', '--bare', remote])
    await git('remote', 'add', 'origin', remote)
    await write('notes.md', HOME_PATH)
    await git('add', '.')
    await git('commit', '--no-verify', '-qm', 'add notes')

    assertFound(await git('push', 'origin', 'main'), 'home-path')
  })
})
