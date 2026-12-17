import { Global, Inject, Logger, Module, OnApplicationShutdown } from '@nestjs/common'
import type { ExtractTablesWithRelations } from 'drizzle-orm'
import { drizzle, NodePgDatabase, NodePgTransaction } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { join } from 'node:path'
import { Pool } from 'pg'
import { config } from '../config'
import * as schema from './schema'

export type Db = NodePgDatabase<typeof schema>

// tx из db.transaction(): передаём в методы, чтобы они работали в той же транзакции
export type Tx = NodePgTransaction<typeof schema, ExtractTablesWithRelations<typeof schema>>

export const DB = Symbol('DB')

const PG_POOL = Symbol('PG_POOL')

const logger = new Logger('DbModule')

@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      useFactory: () => {
        const pool = new Pool({ connectionString: config.databaseUrl })
        // БД оборвала простаивающее соединение. Без обработчика Node.js завершит процесс
        pool.on('error', (err) => logger.error(`Idle client error: ${err.message}`))
        return pool
      },
    },
    {
      provide: DB,
      inject: [PG_POOL],
      useFactory: async (pool: Pool) => {
        const db = drizzle(pool, { schema })
        // SQL-миграции не компилируются в dist — читаем их из src
        await migrate(db, { migrationsFolder: join(__dirname, '../../src/db/migrations') })
        return db
      },
    },
  ],
  exports: [DB],
})
export class DbModule implements OnApplicationShutdown {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async onApplicationShutdown() {
    await this.pool.end()
  }
}
