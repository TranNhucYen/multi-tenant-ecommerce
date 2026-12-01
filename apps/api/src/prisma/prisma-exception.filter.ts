import {
  type ArgumentsHost,
  Catch,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { BaseExceptionFilter, HttpAdapterHost } from '@nestjs/core';
import { Prisma } from '../generated/prisma/client';
import { PrismaErrorCode } from './prisma-error';

@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter extends BaseExceptionFilter {
  constructor(adapterHost: HttpAdapterHost) {
    super(adapterHost.httpAdapter);
  }

  override catch(
    error: Prisma.PrismaClientKnownRequestError,
    host: ArgumentsHost,
  ) {
    switch (error.code) {
      case PrismaErrorCode.UniqueConstraint:
        return super.catch(
          new ConflictException('A record with these values already exists'),
          host,
        );
      case PrismaErrorCode.ForeignKeyConstraint:
        return super.catch(
          new ConflictException('The operation conflicts with a related record'),
          host,
        );
      case PrismaErrorCode.RecordNotFound:
        return super.catch(new NotFoundException('Record not found'), host);
      default:
        return super.catch(error, host);
    }
  }
}
