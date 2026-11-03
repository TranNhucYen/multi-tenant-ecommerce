import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';

import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const logger = new Logger('HTTP');

  app.use((request: Request, response: Response, next: NextFunction) => {
    response.on('finish', () => {
      logger.log(`${request.method} ${request.originalUrl} ${response.statusCode}`);
    });
    next();
  });

  app.enableCors();
  await app.listen(3000);
}

void bootstrap();
