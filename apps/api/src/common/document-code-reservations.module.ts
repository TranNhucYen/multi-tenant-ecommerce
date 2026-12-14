import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PrismaModule } from '../prisma/prisma.module';
import { DocumentCodeReservations } from './document-code-reservations.service';

@Module({
  imports: [ConfigModule, JwtModule.register({}), PrismaModule],
  providers: [DocumentCodeReservations],
  exports: [DocumentCodeReservations],
})
export class DocumentCodeReservationsModule {}
