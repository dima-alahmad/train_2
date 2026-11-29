import { existsSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import { GlobalHttpExceptionFilter } from './http-exception.filter.js';

async function bootstrap() {
  if (existsSync('.env')) {
    process.loadEnvFile();
  }

  const { AppModule, ObserveInstrument } = await import('./app.module.js');
  const app = await NestFactory.create(AppModule, {
    instrument: ObserveInstrument,
  });

  app.useGlobalFilters(new GlobalHttpExceptionFilter());

  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();