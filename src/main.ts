import 'reflect-metadata'
import { Logger } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.module'
import { config } from './config'

async function bootstrap() {
  const app = await NestFactory.create(AppModule)
  app.enableShutdownHooks()
  await app.listen(config.port)
}

bootstrap().catch((err: unknown) => {
  new Logger('Bootstrap').error(err)
  process.exit(1)
})
