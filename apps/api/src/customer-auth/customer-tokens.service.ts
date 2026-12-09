import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { z } from 'zod';
import { positiveBigIntIdSchema } from '../authorization/pipes/positive-bigint-id.pipe';

const audience = 'storefront-customer';
const accountClaims = z.object({ sub: positiveBigIntIdSchema });
type TokenType = 'customer-access' | 'customer-refresh';

@Injectable()
export class CustomerTokensService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async session(customerId: bigint, storeId: bigint) {
    const [accessToken, refreshToken] = await Promise.all([
      this.sign('customer-access', storeId, customerId, 15 * 60),
      this.sign('customer-refresh', storeId, customerId, 7 * 24 * 60 * 60),
    ]);
    return { accessToken, refreshToken };
  }

  private sign(
    type: TokenType,
    storeId: bigint,
    customerId: bigint,
    expiresIn: number,
  ) {
    return this.jwt.signAsync(
      { sub: customerId.toString(), type, storeId: storeId.toString() },
      {
        expiresIn,
        audience,
        algorithm: 'HS256',
        secret: this.secret(type),
      },
    );
  }

  async readSession(token: string, storeId: bigint, type: TokenType) {
    const secret = this.secret(type);
    const payload = await this.jwt
      .verifyAsync<{ type?: unknown; storeId?: unknown; exp?: unknown }>(
        token,
        {
          audience,
          algorithms: ['HS256'],
          secret,
        },
      )
      .catch(() => {
        throw new UnauthorizedException('Invalid or expired customer token');
      });
    const parsed = accountClaims.safeParse(payload);
    if (
      !parsed.success ||
      payload.type !== type ||
      payload.storeId !== storeId.toString() ||
      typeof payload.exp !== 'number'
    ) {
      throw new UnauthorizedException('Invalid or expired customer token');
    }
    return parsed.data;
  }

  private secret(type: TokenType) {
    return this.config.getOrThrow<string>(
      type === 'customer-refresh' ? 'JWT_REFRESH_SECRET' : 'JWT_ACCESS_SECRET',
    );
  }
}
