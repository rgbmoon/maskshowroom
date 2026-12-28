import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import type * as schema from './schema'

/** Клиент Drizzle со схемой проекта. */
export type Database = NodePgDatabase<typeof schema>
