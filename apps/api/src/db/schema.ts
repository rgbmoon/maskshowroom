import { index, integer, json, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core'

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow()

/** Загруженные модели. Файлы лежат в хранилище под именем `sha256`. */
export const models = pgTable('models', {
  id: uuid('id').primaryKey().defaultRandom(),
  sha256: text('sha256').notNull().unique(),
  sizeBytes: integer('size_bytes').notNull(),
  previewSha256: text('preview_sha256'),
  /** Цвет комнаты вокруг маски, `#rrggbb`. */
  roomColor: text('room_color').notNull(),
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
