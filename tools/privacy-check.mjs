#!/usr/bin/env node
// Проверка публичного репозитория на личные данные и секреты. Без зависимостей: работает до `npm install`.
//
//   node tools/privacy-check.mjs --all              все файлы, кроме игнорируемых git
//   node tools/privacy-check.mjs --staged           подготовленные к коммиту файлы
//   node tools/privacy-check.mjs --identity         имя и почта автора будущего коммита
//   node tools/privacy-check.mjs --message <файл>   сообщение коммита
//   node tools/privacy-check.mjs --push             коммиты из stdin хука pre-push
//   node tools/privacy-check.mjs --stdin            любой текст перед публикацией: PR, issue, комментарий
//
// Личные слова владельца лежат в `privacy-terms.local` (в git не попадает): по слову на строку, `*` в конце — любое
// окончание, `#` — комментарий. Найденное значение в отчёт не выводится: логи CI публичны.

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, readFileSync, readlinkSync } from 'node:fs'
import path from 'node:path'

const TERMS_FILE = 'privacy-terms.local'
const ZERO_SHA = /^0+$/
const MAX_BUFFER = 1024 * 1024 * 1024

const ASSET_EXTENSIONS = /\.(png|jpe?g|webp|avif|gif|svg|css|m?[jt]sx?|json)$/i
const SAFE_EMAIL =
  /^(no-?reply@.+|git@.+|.+@users\.noreply\.github\.com|.+@(.+\.)?example\.(com|org|net)|.+\.(test|example|invalid))$/i
const SAFE_HOME_NAMES = new Set(['user', 'username', 'name', 'you', 'me', 'app', 'node', 'runner', 'shared'])
const SAFE_PASSWORD = /^([$<{].*|password|change-?me|example|x+|\*+)$/i
const SAFE_IPS = new Set(['1.1.1.1', '8.8.8.8', '8.8.4.4', '255.255.255.255'])
/** Локальные, служебные и документационные сети. */
const SAFE_IP_RANGES =
  /^(0|10|127|22[4-9]|23\d)\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\.|^169\.254\.|^192\.0\.2\.|^198\.51\.100\.|^203\.0\.113\./

/** Правила для текста: `isSafe` отсеивает заглушки, `isNoisy` — правило, которое ложно срабатывает в lock-файлах и SVG. */
const TEXT_RULES = [
  {
    id: 'email',
    hint: 'адрес почты; для примеров есть user@example.com',
    pattern: /[\p{L}\d._%+-]+@[\p{L}\d-]+(?:\.[\p{L}\d-]+)*\.\p{L}{2,}/giu,
    isSafe: ([value]) => SAFE_EMAIL.test(value) || ASSET_EXTENSIONS.test(value),
    isNoisy: true,
  },
  {
    id: 'home-path',
    hint: 'путь к домашней папке; пиши путь от корня репозитория',
    pattern: /(?<![\w.])(?:\/Users|\/home|[A-Z]:\\+Users)[/\\]+([\p{L}\d._-]+)/gu,
    isSafe: ([, name]) => SAFE_HOME_NAMES.has(name.toLowerCase()),
  },
  {
    id: 'phone',
    hint: 'номер телефона',
    pattern: /(?<![\w+])\+\d[\d\s()-]{8,18}\d(?!\d)/g,
    isSafe: ([value]) => value.replace(/\D/g, '').length < 10,
    isNoisy: true,
  },
  {
    id: 'public-ip',
    hint: 'публичный IP-адрес; адрес сервера живёт в окружении',
    pattern: /(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/g,
    isSafe: ([value]) =>
      SAFE_IPS.has(value) || SAFE_IP_RANGES.test(value) || value.split('.').some((octet) => Number(octet) > 255),
    isNoisy: true,
  },
  {
    id: 'private-key',
    hint: 'приватный ключ',
    pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g,
  },
  {
    id: 'token',
    hint: 'токен доступа',
    pattern:
      /\b(?:gh[pousr]_[A-Za-z\d]{30,}|github_pat_\w{30,}|sk-[\w-]{20,}|AKIA[A-Z\d]{16}|AIza[\w-]{35}|xox[abprs]-[\w-]{10,}|npm_[A-Za-z\d]{36}|eyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,})/g,
  },
  {
    id: 'url-password',
    hint: 'пароль в строке подключения; значение берётся из окружения',
    pattern: /\b[a-z][a-z\d+.-]*:\/\/[^\s:/@'"`]+:([^\s@/'"`]+)@/gi,
    isSafe: ([, password]) => SAFE_PASSWORD.test(password),
  },
]

/** Модели демо-масок из `demo/`, sha256 содержимого. Они сделаны кодом; модель любой другой маски проверка не пропустит. */
const DEMO_MODELS = new Set([
  '233664c438f8bd2ce0213be2774c71c4b1fb825153d3908292fa779c0b04cc86',
  '2c65c1daabfa862c3daf39f3addb61fb222111e795f1715e13144f81ef0da7ff',
  '47bb8488b108940f41ad7edeed0d6fccfbf9dfb610f362b6c70c0996cb2aad59',
  '693fc9164b74c8b2d2e76a5e8943a029f7e72557d4c6bfc0b7fb42ccde64109d',
  '7015dc04159a9b375f008c3dbf9917a585f071ec875aeb057241e1b036662aa7',
  '7860a29702c321ea1e9ab0fe4e6792668d2ab2ee538a2d20a919b08864881881',
  '8a73df6b92414d6e8fb601a0790b5b200b5e492ee1d4406c33cc18ec01d04417',
  'b83c1c91f0cb214cc5e9e0c474e1c15f0d6977b1e7cd5dc466d6dc55c5237514',
])

/** Файлы, которых в публичном репозитории быть не должно, даже если их добавили через `git add -f`. */
const FILE_RULES = [
  { id: 'env-file', hint: 'файл окружения', pattern: /(^|\/)\.env(?!\.example$)(\.[^/]+)?$/ },
  { id: 'local-file', hint: 'локальный файл', pattern: /\.local(\.[^/]+|\/.*)?$|^ROADMAP\.md$/ },
  { id: 'key-file', hint: 'файл ключа', pattern: /\.(pem|key|p12|pfx)$|(^|\/)id_(rsa|ed25519|ecdsa)$/ },
  { id: 'dump-file', hint: 'дамп данных', pattern: /\.(dump|bak|sql\.gz)$/ },
  {
    id: 'model-file',
    hint: 'модель маски; маски авторов хранятся в masks.local/, а в git — только фикстуры, своя фигура и демо-маски',
    pattern:
      /^(?!(?:.*\/)?fixtures\/)(?!apps\/web\/src\/assets\/figure\/[^/]+\.glb$).*\.(glb|gltf|fbx|obj|stl|blend\d*|ztl|zpr|usdz|spp)$/i,
  },
  {
    id: 'demo-file',
    hint: 'другая копия базы; в demo/ лежит только копия с демо-масками, маски авторов хранятся в masks.local/',
    pattern: /^demo\/(?!maskshowroom-2026-12-30T17-42-22Z\/)/,
  },
  {
    id: 'archive-file',
    hint: 'архив; что внутри, проверка не видит',
    pattern: /\.(zip|7z|rar|tar|tgz|gz|bz2|xz|zst)$/i,
  },
]
const MODEL_RULE = FILE_RULES.find(({ id }) => id === 'model-file')
/** Папки, где модель на месте: фикстуры и своя фигура. */
const MODEL_PLACES = /(^|\/)fixtures\/|^apps\/web\/src\/assets\/figure\/[^/]+\.glb$/

const git = (args, options = {}) =>
  execFileSync('git', args, { maxBuffer: MAX_BUFFER, stdio: ['pipe', 'pipe', 'inherit'], ...options })
const gitText = (args) => git(args).toString('utf8').trim()

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Читает личные слова; в git worktree файл берётся из основной рабочей папки. */
const loadTerms = () => {
  const root = gitText(['rev-parse', '--show-toplevel'])
  const commonDir = path.resolve(gitText(['rev-parse', '--git-common-dir']))
  const file = [root, path.dirname(commonDir)].map((dir) => path.join(dir, TERMS_FILE)).find(existsSync)

  if (!file) {
    console.warn(
      `privacy-check: нет ${TERMS_FILE}, личные имена и названия не проверяются; см. AGENTS.md, «Первый запуск»`
    )

    return []
  }

  return readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map((line, index) => ({ line: index + 1, term: line.trim() }))
    .filter(({ term }) => term && !term.startsWith('#'))
    .map(({ line, term }) => {
      const isPrefix = term.endsWith('*')
      const words = (isPrefix ? term.slice(0, -1) : term).split(/[\s_-]+/).filter(Boolean)
      // Слова ищутся и слитно, и через пробел, дефис или подчёркивание
      const body = words.map(escapeRegExp).join('[\\s_-]*')

      return {
        id: 'private-term',
        hint: `личное слово из ${TERMS_FILE}, строка ${line}`,
        pattern: new RegExp(`(?<![\\p{L}\\p{N}])${body}${isPrefix ? '' : '(?![\\p{L}\\p{N}])'}`, 'giu'),
      }
    })
}

const findings = new Set()
const report = (place, { id, hint }) => findings.add(`${place}  [${id}] ${hint}`)

const terms = loadTerms()
const homePathRule = TEXT_RULES.find(({ id }) => id === 'home-path')

const scan = (text, rules, onMatch) => {
  for (const rule of rules) {
    for (const match of text.matchAll(rule.pattern)) {
      if (!rule.isSafe?.(match)) onMatch(rule, match.index)
    }
  }
}

const checkText = (place, text, rules = [...TEXT_RULES, ...terms]) =>
  scan(text, rules, (rule, index) => report(`${place}:${text.slice(0, index).split('\n').length}`, rule))

/** Метаданные снимка хранят геометку, модель телефона и имя автора. */
const hasExif = (data) => {
  const isJpeg = data[0] === 0xff && data[1] === 0xd8
  const isPng = data.subarray(1, 4).toString('latin1') === 'PNG'
  const isWebp = data.subarray(8, 12).toString('latin1') === 'WEBP'

  return (
    (isJpeg && data.includes('Exif\0\0', 0, 'latin1')) ||
    (isPng && data.includes('eXIf', 0, 'latin1')) ||
    (isWebp && data.includes('EXIF', 0, 'latin1'))
  )
}

const checkPath = (file, place = file) => {
  for (const rule of FILE_RULES) if (rule.pattern.test(file)) report(place, rule)

  scan(file, terms, (rule) => report(`${place} (имя файла)`, rule))
}

/** Узнаёт GLB по содержимому: в хранилище и копиях базы модели лежат без расширения. */
const isStrayModel = (file, data) =>
  data.subarray(0, 4).toString('latin1') === 'glTF' &&
  !MODEL_PLACES.test(file) &&
  !DEMO_MODELS.has(createHash('sha256').update(data).digest('hex'))

const checkContent = (file, data, place = file) => {
  if (isStrayModel(file, data)) report(place, MODEL_RULE)

  if (data.subarray(0, 8000).includes(0)) {
    // В бинарном файле ищутся только личные слова и пути: остальные правила ловят случайные байты
    scan(data.toString('utf8'), [homePathRule, ...terms], (rule) => report(`${place} (бинарный)`, rule))

    if (hasExif(data)) report(place, { id: 'image-exif', hint: 'EXIF в картинке; сохрани её без метаданных' })

    return
  }

  const isNoisyFile = /(^|\/)package-lock\.json$|\.svg$/.test(file)

  checkText(place, data.toString('utf8'), [...TEXT_RULES.filter((rule) => !isNoisyFile || !rule.isNoisy), ...terms])
}

const checkIdentity = (place, name, email) => {
  if (!SAFE_EMAIL.test(email)) report(place, { id: 'identity', hint: 'почта автора видна всем; нужен noreply-адрес' })

  scan(name, terms, (rule) => report(`${place} (имя автора)`, rule))
}

/** Разбирает вывод `--raw -z` в пары «объект — путь»; подмодули пропускаются. */
const parseRaw = (output) => {
  const tokens = output.toString('utf8').split('\0')
  const entries = []

  for (let index = 0; index < tokens.length; index += 1) {
    const meta = tokens[index].trim()

    if (meta.startsWith(':')) {
      const [, mode, , sha] = meta.split(' ')

      index += 1
      if (mode !== '160000') entries.push({ sha, file: tokens[index] })
    }
  }

  return entries
}

/** Читает объекты одним процессом git. */
const readBlobs = (shas) => {
  const blobs = new Map()

  if (shas.length === 0) return blobs

  const output = git(['cat-file', '--batch'], { input: `${shas.join('\n')}\n` })
  let offset = 0

  while (offset < output.length) {
    const headerEnd = output.indexOf(10, offset)
    const [sha, , size] = output.subarray(offset, headerEnd).toString('latin1').split(' ')
    const start = headerEnd + 1

    blobs.set(sha, output.subarray(start, start + Number(size)))
    offset = start + Number(size) + 1
  }

  return blobs
}

const checkEntries = (entries, label = '') => {
  const blobs = readBlobs([...new Set(entries.map(({ sha }) => sha))])

  for (const { sha, file } of entries) {
    checkPath(file, `${label}${file}`)
    checkContent(file, blobs.get(sha), `${label}${file}`)
  }
}

const RAW_FLAGS = ['--raw', '-z', '--no-abbrev', '--no-renames', '--diff-filter=AMT']

const checkStaged = () => checkEntries(parseRaw(git(['diff', '--cached', ...RAW_FLAGS])))

const checkAll = () => {
  const root = gitText(['rev-parse', '--show-toplevel'])
  const files = git(['ls-files', '-co', '--exclude-standard', '-z'], { cwd: root }).toString('utf8').split('\0')

  for (const file of new Set(files.filter(Boolean))) {
    const absolute = path.join(root, file)
    const stats = lstatSync(absolute, { throwIfNoEntry: false })

    if (stats?.isSymbolicLink()) {
      checkPath(file)
      checkContent(file, Buffer.from(readlinkSync(absolute)))
    } else if (stats?.isFile()) {
      checkPath(file)
      checkContent(file, readFileSync(absolute))
    }
  }
}

const checkAuthor = () => {
  for (const kind of ['AUTHOR', 'COMMITTER']) {
    const [, name, email] = gitText(['var', `GIT_${kind}_IDENT`]).match(/^(.*) <(.*)> \d+ [+-]\d+$/) ?? ['', '', '']

    checkIdentity(`git ${kind.toLowerCase()}`, name, email)
  }
}

const checkMessage = (file) => {
  const [message] = readFileSync(file, 'utf8').split(/^# -+ >8 -+$/m)

  checkText('сообщение коммита', message.replace(/^#.*$/gm, ''))
}

const isKnownObject = (sha) => {
  try {
    git(['cat-file', '-e', sha], { stdio: 'ignore' })

    return true
  } catch {
    return false
  }
}

/** Проверяет каждый новый коммит целиком: данные, удалённые следующим коммитом, остаются в истории. */
const checkPush = () => {
  for (const line of readFileSync(0, 'utf8').split('\n').filter(Boolean)) {
    const [localRef, localSha, remoteRef, remoteSha] = line.split(' ')

    if (ZERO_SHA.test(localSha)) continue

    checkText('имя ветки или тега', `${localRef}\n${remoteRef}`, terms)

    if (gitText(['cat-file', '-t', localSha]) === 'tag') checkText('тег', gitText(['cat-file', 'tag', localSha]))

    const isUpdate = !ZERO_SHA.test(remoteSha) && isKnownObject(remoteSha)
    const range = isUpdate ? [localSha, `^${remoteSha}`] : [localSha, '--not', '--remotes']
    const log = gitText(['log', '--format=%H%x1f%an%x1f%ae%x1f%cn%x1f%ce%x1f%B%x1e', ...range])

    for (const record of log.split('\x1e').filter((item) => item.trim())) {
      const [sha, authorName, authorEmail, committerName, committerEmail, message] = record.trim().split('\x1f')
      const place = `коммит ${sha.slice(0, 8)}`

      checkIdentity(`${place}, автор`, authorName, authorEmail)
      checkIdentity(`${place}, коммиттер`, committerName, committerEmail)
      checkText(`${place}, сообщение`, message ?? '')
    }

    const history = ['-c', 'log.showRoot=true', 'log', '-m', '--format=', ...RAW_FLAGS, ...range]

    checkEntries(parseRaw(git(history)), 'история: ')
  }
}

const MODES = {
  '--all': checkAll,
  '--staged': checkStaged,
  '--identity': checkAuthor,
  '--message': checkMessage,
  '--push': checkPush,
  '--stdin': () => checkText('текст', readFileSync(0, 'utf8')),
}

const args = process.argv.slice(2)

if (args.length === 0 || (args.includes('--message') && !args[args.indexOf('--message') + 1])) {
  console.error(`Использование: node tools/privacy-check.mjs ${Object.keys(MODES).join(' | ')}`)
  process.exit(2)
}

for (let index = 0; index < args.length; index += 1) {
  const mode = MODES[args[index]]

  if (!mode) {
    console.error(`privacy-check: неизвестный режим ${args[index]}`)
    process.exit(2)
  }

  if (mode === checkMessage) {
    index += 1
    mode(args[index])
  } else {
    mode()
  }
}

if (findings.size > 0) {
  console.error(`privacy-check: найдено ${findings.size}\n`)
  for (const finding of findings) console.error(`  ${finding}`)
  console.error('\nУбери данные и повтори. Обходить проверку (--no-verify) нельзя: см. AGENTS.md, «Личные данные».')
  process.exit(1)
}

console.log('privacy-check: чисто')
