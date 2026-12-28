import js from '@eslint/js'
import { defineConfig, globalIgnores } from 'eslint/config'
import prettierConfig from 'eslint-config-prettier'
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript'
import importX from 'eslint-plugin-import-x'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'
import tseslint from 'typescript-eslint'

// Блоки границ проверяют направление импортов из AGENTS.md, разделы «Архитектура веба» и «Архитектура API».
//
// Важно: в flat-config правила одного имени не складываются, а заменяются целиком. Поэтому каждый блок объявляет ПОЛНЫЙ
// набор ограничений для своих файлов, а блоки идут от общего к частному — побеждает последний совпавший.
const boundary = (files, { patterns = [], paths = [] }) => ({
  files,
  rules: {
    'no-restricted-imports': ['error', { patterns, paths }],
  },
})

/** Запрет импорта слоёв `#src/<слой>`. Задан через regex: в синтаксисе gitignore строка с ведущим `#` — комментарий. */
const forbidLayers = (layers, message, allowTypeImports = false) => ({
  regex: `^(#src|\\.)/(${layers.join('|')})(/|$)`,
  message,
  allowTypeImports,
})

// Путь через `..` обошёл бы проверку слоёв: другой каталог всегда импортируется через `#src/`
const NO_PARENT = { regex: '^\\.\\.(/|$)', message: 'Другой каталог импортируется через #src/.' }

const NO_APPS = { regex: '^@maskshowroom/(web|api)(/|$)', message: 'Приложения друг друга не импортируют.' }

const NO_FIXTURES = {
  regex: '^@maskshowroom/contracts/fixtures/',
  message: 'Фикстуры — для тестов: в код приложения они не попадают.',
}

// ---------------------------------------------------------------------------------------------------------------- веб

const NO_THREE = {
  regex: '^(three|@types/three)(/|$)',
  message: 'three импортируют только engine, views, controllers и scenes.',
}

const NO_REACT = {
  regex: '^(react|react-dom|mobx-react-lite)(/|$)',
  message: 'React знают только pages, components и main.tsx: сцена общается с ним через сторы.',
}

const NO_CONTRACTS = {
  regex: '^@maskshowroom/contracts(/|$)',
  message: 'Контракты API импортируют api, pages и components.',
}

const NO_AUTO_OBSERVABLE = {
  name: 'mobx',
  importNames: ['makeAutoObservable'],
  message: 'Сторы — классы с декораторами и makeObservable(this).',
}

const NO_RAW_SUBSCRIBE = {
  name: 'mobx',
  importNames: ['makeAutoObservable', 'reaction', 'autorun', 'when'],
  message: 'Подписки — через watch базы контроллера; сторы — makeObservable(this).',
}

const NO_CONTAINER = {
  name: 'inversify',
  importNames: ['Container'],
  message: 'Контейнер один и живёт в main.tsx: зависимости приходят в конструктор.',
}

const WEB = 'apps/web/src'
const WEB_BASE = [NO_PARENT, NO_APPS, NO_FIXTURES]
const WEB_PATHS = [NO_RAW_SUBSCRIBE, NO_CONTAINER]

/** Слой веба: каталоги и список слоёв, которые ему запрещены. */
const webLayer = (dirs, { forbidden, message, extra = [], paths = WEB_PATHS }) =>
  boundary(
    dirs.map((dir) => `${WEB}/${dir}/**/*.{ts,tsx}`),
    { patterns: [...WEB_BASE, ...extra, forbidLayers(forbidden, message)], paths }
  )

const ENGINE_LAYER = {
  forbidden: ['api', 'stores', 'views', 'controllers', 'scenes', 'pages', 'components'],
  message: 'engine не знает приложения: сцену он получает через DI.',
  extra: [NO_REACT, NO_CONTRACTS],
}

const webLayers = [
  boundary([`${WEB}/**/*.{ts,tsx}`], {
    patterns: [
      ...WEB_BASE,
      NO_THREE,
      NO_REACT,
      NO_CONTRACTS,
      // Лист: значения из слоёв сюда не приходят, развязка — через import type, на ней стоит DI
      forbidLayers(
        ['engine', 'api', 'stores', 'views', 'controllers', 'scenes', 'pages', 'components'],
        'types, constants, tokens и utils — лист графа: слои импортируются только через import type.',
        true
      ),
    ],
    paths: WEB_PATHS,
  }),
  webLayer(['engine'], ENGINE_LAYER),
  // База контроллера — единственное место, где подписка ставится напрямую: она ею и владеет
  boundary([`${WEB}/engine/live-controller.ts`], {
    patterns: [...WEB_BASE, ...ENGINE_LAYER.extra, forbidLayers(ENGINE_LAYER.forbidden, ENGINE_LAYER.message)],
    paths: [NO_AUTO_OBSERVABLE, NO_CONTAINER],
  }),
  webLayer(['api'], {
    forbidden: ['engine', 'stores', 'views', 'controllers', 'scenes', 'pages', 'components'],
    message: 'api знает только контракты и лист.',
    extra: [NO_THREE, NO_REACT],
  }),
  webLayer(['stores'], {
    forbidden: ['engine', 'views', 'controllers', 'scenes', 'pages', 'components'],
    message: 'Стор знает только api и лист.',
    extra: [NO_THREE, NO_REACT, NO_CONTRACTS],
  }),
  webLayer(['views'], {
    forbidden: ['api', 'stores', 'controllers', 'scenes', 'pages', 'components'],
    message: 'View рисует: сторов, контроллеров и React он не знает.',
    extra: [NO_REACT, NO_CONTRACTS],
  }),
  webLayer(['controllers'], {
    forbidden: ['api', 'scenes', 'pages', 'components'],
    message: 'Контроллер знает views, stores, engine и лист.',
    extra: [NO_REACT, NO_CONTRACTS],
  }),
  webLayer(['scenes'], {
    forbidden: ['api', 'stores', 'pages', 'components'],
    message: 'Сцена — раскладка контроллеров и views: сторов и интерфейса она не знает.',
    extra: [NO_REACT, NO_CONTRACTS],
  }),
  webLayer(['pages', 'components'], {
    forbidden: ['engine', 'api', 'views', 'controllers', 'scenes'],
    message: 'Интерфейс знает только сторы, контракты и лист: со сценой он общается через сторы.',
    extra: [NO_THREE],
  }),
  // Composition root
  boundary([`${WEB}/main.tsx`], { patterns: WEB_BASE, paths: [NO_RAW_SUBSCRIBE] }),
]

// ---------------------------------------------------------------------------------------------------------------- API

const NO_DB = {
  regex: '^(drizzle-orm|pg)(/|$)',
  message: 'Базу знают только db/ и *.repository.ts.',
}

const NO_FS = {
  regex: '^(node:)?fs(/|$)',
  message: 'Файловую систему знает только storage/.',
}

const NO_DB_LAYER = {
  regex: '^#src/db/|\\.repository$',
  message: 'К базе ведёт только сервис через репозиторий.',
}

const NO_HTTP = [
  { regex: '^(express|express-session|@nestjs/platform-express)(/|$)', message: 'Сервис не знает HTTP.' },
  {
    group: ['@nestjs/common'],
    importNamePattern: '(Exception|HttpStatus|Req|Res|Request|Response)$',
    message: 'Сервис не знает HTTP: он бросает доменную ошибку, в код ответа её переводит фильтр.',
  },
]

const API = 'apps/api/src'
const API_BASE = [NO_PARENT, NO_APPS, NO_FIXTURES]

const apiLayers = [
  boundary([`${API}/**/*.ts`], { patterns: [...API_BASE, NO_DB, NO_FS] }),
  boundary([`${API}/**/*.controller.ts`], {
    patterns: [
      ...API_BASE,
      NO_DB,
      NO_FS,
      NO_DB_LAYER,
      { regex: '^#src/storage/', message: 'Контроллер зовёт сервис, а не хранилище.' },
    ],
  }),
  boundary([`${API}/**/*.service.ts`], {
    patterns: [
      ...API_BASE,
      NO_DB,
      NO_FS,
      ...NO_HTTP,
      { regex: '^#src/db/', message: 'Сервис ходит в базу через репозиторий.' },
    ],
  }),
  boundary([`${API}/**/*.repository.ts`, `${API}/db/**/*.ts`], { patterns: [...API_BASE, NO_FS] }),
  boundary([`${API}/storage/**/*.ts`], { patterns: [...API_BASE, NO_DB] }),
]

const contractsLayer = boundary(['packages/contracts/**/*.ts'], { patterns: [NO_PARENT, NO_APPS] })

/** Свои зависимости пакета. Из-за общего `node_modules` чужая нашлась бы и без записи в `package.json`. */
const ownDependencies = ['apps/web', 'apps/api', 'packages/contracts'].flatMap((dir) => [
  {
    files: [`${dir}/**/*.{ts,tsx}`],
    rules: {
      // Инструменты вроде vitest стоят в корне
      'import-x/no-extraneous-dependencies': [
        'error',
        { packageDir: [import.meta.dirname, `${import.meta.dirname}/${dir}`] },
      ],
    },
  },
  {
    files: [`${dir}/src/**/*.{ts,tsx}`],
    rules: {
      'import-x/no-extraneous-dependencies': [
        'error',
        { packageDir: `${import.meta.dirname}/${dir}`, devDependencies: false },
      ],
    },
  },
])

export default defineConfig(
  globalIgnores([
    '**/dist/**',
    '**/coverage/**',
    '**/playwright-report/**',
    '**/test-results/**',
    // Рабочие копии агентов проверяются из своих каталогов
    '.claude/**',
    // Локальные заметки и прототипы, в git не попадают
    '**/*.local/**',
  ]),
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx,js,mjs}'],
    languageOptions: { globals: globals.node },
    settings: {
      // Свои модули — группа internal: после npm-зависимостей, через пустую строку
      'import-x/internal-regex': '^(#|@maskshowroom/)',
      // Без этих настроек import-x не резолвит и не разбирает .ts-файлы, и no-cycle не находит циклов
      'import-x/extensions': importX.flatConfigs.typescript.settings['import-x/extensions'],
      'import-x/parsers': importX.flatConfigs.typescript.settings['import-x/parsers'],
      'import-x/resolver-next': [
        createTypeScriptImportResolver({
          noWarnOnMultipleProjects: true,
          project: ['packages/*/tsconfig.json', 'apps/*/tsconfig.json'].map((file) => `${import.meta.dirname}/${file}`),
        }),
      ],
    },
    plugins: { 'import-x': importX },
    rules: {
      'no-plusplus': ['error', { allowForLoopAfterthoughts: true }],
      'prefer-destructuring': ['error', { object: true, array: false }],
      'object-shorthand': ['error', 'always'],

      'import-x/no-duplicates': 'error',
      'import-x/no-self-import': 'error',
      'import-x/no-cycle': ['error', { maxDepth: Infinity, ignoreExternal: true }],
      'import-x/order': [
        'error',
        {
          groups: ['builtin', 'external', 'internal', 'parent', 'sibling', 'index'],
          'newlines-between': 'always',
          alphabetize: { order: 'asc', caseInsensitive: true },
        },
      ],
    },
  },
  {
    // Проверка с типами: промис без await и без обработки — ошибка, осознанный запуск без ожидания помечается void
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      '@typescript-eslint/no-deprecated': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
    },
  },
  {
    // Корневые конфиги не входят ни в один tsconfig.json
    files: ['*.ts'],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { parserOptions: { projectService: false } },
  },
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        { selector: 'ExportAllDeclaration', message: 'Баррелей нет: реэкспорт только именованный.' },
        { selector: 'TSEnumDeclaration', message: 'Вместо enum — объект as const и производный тип.' },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-use-before-define': ['error', { variables: false, functions: false, classes: false }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', enableAutofixRemoval: { imports: true } },
      ],
      '@typescript-eslint/ban-ts-comment': [
        'error',
        { 'ts-ignore': true, 'ts-expect-error': 'allow-with-description' },
      ],
    },
  },
  {
    // Дублёр повторяет асинхронный интерфейс, даже когда ждать ему нечего
    files: ['{apps,packages}/*/{tests,e2e}/**/*.{ts,tsx}'],
    rules: { '@typescript-eslint/require-await': 'off' },
  },
  {
    // Default-экспорт остаётся только конфигам: его требуют сами инструменты
    files: ['{apps,packages}/*/{src,tests,e2e,fixtures}/**/*.{ts,tsx}'],
    rules: { 'import-x/no-default-export': 'error' },
  },
  {
    files: ['{apps,packages}/*/src/**/*.{ts,tsx}'],
    rules: { 'no-console': 'error' },
  },
  ...ownDependencies,
  {
    files: ['apps/web/{src,tests,e2e}/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['apps/web/{src,tests}/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended],
  },
  {
    // Кадры идут через тикер: он останавливается, когда на сцене ничего не меняется
    files: [`${WEB}/**/*.{ts,tsx}`],
    ignores: [`${WEB}/engine/ticker.ts`],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'requestAnimationFrame', message: 'Анимация идёт через тикер engine/ticker.ts.' },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'window', property: 'requestAnimationFrame', message: 'Анимация идёт через тикер engine/ticker.ts.' },
      ],
    },
  },
  {
    // Окружение разбирается и проверяется один раз
    files: [`${API}/**/*.ts`],
    ignores: [`${API}/config/**`],
    rules: {
      'no-restricted-properties': [
        'error',
        { object: 'process', property: 'env', message: 'Окружение читает только config/.' },
      ],
    },
  },
  ...webLayers,
  ...apiLayers,
  contractsLayer,
  prettierConfig
)
