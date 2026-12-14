import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { assertActiveStore } from '../stores/assert-active-store';
import {
  allocateDocumentNumber,
  documentNumbering,
  type DocumentTable,
} from './document-code';

const audience = 'document-code-reservation';
type ReservationClaims = { table: string; store: string; number: string };

@Injectable()
export class DocumentCodeReservations {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async reserve(table: DocumentTable, storeId: bigint, actorId: bigint) {
    // The table identifier comes from the internal DocumentTable registry.
    const relation = Prisma.raw(table);
    const { id, code } = await this.prisma.$transaction(async (tx) => {
      await assertActiveStore(tx, storeId);
      return allocateDocumentNumber(tx, table, async (numbering) => {
        const [used] = await tx.$queryRaw<{ id: bigint }[]>`
          SELECT id FROM ${relation}
          WHERE store_id = ${storeId} AND code = ${numbering.code}
        `;
        return used ? undefined : numbering;
      });
    });
    const reservation = await this.jwt.signAsync(
      { table, store: storeId.toString(), number: id.toString() },
      {
        secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
        algorithm: 'HS256',
        audience,
        subject: actorId.toString(),
        expiresIn: '1d',
      },
    );
    return { code, reservation };
  }

  async read(
    reservation: string | undefined,
    table: DocumentTable,
    storeId: bigint,
    actorId: bigint,
  ) {
    if (!reservation) return;
    const claims = await this.jwt
      .verifyAsync<ReservationClaims>(reservation, {
        secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
        algorithms: ['HS256'],
        audience,
        subject: actorId.toString(),
      })
      .catch(() => undefined);
    if (
      claims?.table !== table ||
      claims.store !== storeId.toString() ||
      typeof claims.number !== 'string' ||
      !/^[1-9][0-9]*$/.test(claims.number)
    ) {
      throw new BadRequestException(
        'The document code reservation is invalid or expired',
      );
    }
    return documentNumbering(table, BigInt(claims.number));
  }
}
