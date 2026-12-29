import { index, integer, json, jsonb, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core'

import { DEFAULT_MASK_FIT } from '@maskshowroom/contracts/constants'
import type { MaskFit, ModelReport } from '@maskshowroom/contracts/models'

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow()

/** Загруженные модели. Файлы лежат в хранилище под именем `sha256`. */
export const models = pgTable('models', {
  id: uuid('id').primaryKey().defaultRandom(),
  sha256: text('sha256').notNull().unique(),
  sizeBytes: integer('size_bytes').notNull(),
  /** Лёгкая версия для телефона лежит в том же хранилище. Пусто, если она не нужна или не получилась. */
  lightSha256: text('light_sha256'),
  lightSizeBytes: integer('light_size_bytes'),
  /** Что сервер узнал о маске при загрузке. Пусто у моделей, загруженных до появления отчёта. */
  report: jsonb('report').$type<ModelReport>(),
  /** Снимок сцены для каталога, JPEG. */
  previewSha256: text('preview_sha256'),
  /** Маска на прозрачном фоне для ряда масок, PNG. */
  cutoutSha256: text('cutout_sha256'),
  /** Цвет комнаты вокруг маски, `#rrggbb`. */
  roomColor: text('room_color').notNull(),
  /**
   * С какого времени отсчитывается срок без шоурума: загрузка, повторная загрузка или потеря шоурума. По нему уборка
   * находит брошенные модели.
   */
  createdAt: createdAt(),
})

export const showrooms = pgTable(
  'showrooms',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    title: text('title').notNull(),
    modelId: uuid('model_id')
      .notNull()
      .references(() => models.id, { onDelete: 'restrict' }),
    /** Поправки к автоматической посадке маски. */
    fit: jsonb('fit').$type<MaskFit>().notNull().default(DEFAULT_MASK_FIT),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('showrooms_model_id_idx').on(table.modelId)]
)

export const adminUsers = pgTable('admin_users', {
  id: uuid('id').primaryKey().defaultRandom(),
  login: text('login').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  createdAt: createdAt(),
})

/** Сессии. Колонки задаёт connect-pg-simple (его table.sql), поэтому `expire` — без часового пояса. */
export const session = pgTable(
  'session',
  {
    sid: varchar('sid').primaryKey(),
    sess: json('sess').notNull(),
    expire: timestamp('expire', { precision: 6 }).notNull(),
  },
  (table) => [index('IDX_session_expire').on(table.expire)]
)
