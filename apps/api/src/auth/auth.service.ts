import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService, type JwtSignOptions } from '@nestjs/jwt';
import * as argon2 from 'argon2';

import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAdminDto } from './dto/create-admin.dto';
import { LoginAuthDto } from './dto/login-auth.dto';
import { RegisterSellerDto } from './dto/register-seller.dto';
import { jwtPayload } from './types/jwt-payload.type';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) { }

  async generateTokens(userId: bigint) {
    const sub = userId.toString();

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(
        { sub, type: 'access' satisfies jwtPayload['type'] },
        {
          secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
          expiresIn: (this.configService.get<string>('JWT_ACCESS_EXPIRES_IN') ?? '15m') as JwtSignOptions['expiresIn'],
        },
      ),
      this.jwtService.signAsync(
        { sub, type: 'refresh' satisfies jwtPayload['type'] },
        {
          secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
          expiresIn: (this.configService.get<string>('JWT_REFRESH_EXPIRES_IN') ?? '7d') as JwtSignOptions['expiresIn'],
        },
      ),
    ]);

    return { accessToken, refreshToken };
  }

  async login(data: LoginAuthDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: data.email }
    });

    if (!user || !(await argon2.verify(user.password, data.password))) {
      throw new UnauthorizedException('Email or password is incorrect');
    }

    if (user.status !== 'active') {
      throw new UnauthorizedException('Account is not active');
    }

    const tokens = await this.generateTokens(user.id);

    return {
      ...tokens,
      user: this.toSafeUser(user),
    };
  }

  async registerSeller(data: RegisterSellerDto) {
    const user = await this.createUser(data, 'seller');
    const tokens = await this.generateTokens(user.id);

    return {
      ...tokens,
      user: this.toSafeUser(user),
    };
  }

  async createAdmin(data: CreateAdminDto) {
    const user = await this.createUser(data, 'admin', data.adminRole);

    return this.toSafeUser(user);
  }

  async refreshTokens(refreshToken: string) {
    let payload: jwtPayload;

    try {
      payload = await this.jwtService.verifyAsync<jwtPayload>(refreshToken, {
        secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (payload.type !== 'refresh' || !/^\d+$/.test(payload.sub)) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: BigInt(payload.sub) },
      select: { id: true, status: true },
    });

    if (!user || user.status !== 'active') {
      throw new UnauthorizedException('Account is not active');
    }

    return this.generateTokens(user.id);
  }

  private async createUser(
    data: RegisterSellerDto | CreateAdminDto,
    type: 'seller' | 'admin',
    adminRole?: 'manager' | 'operator',
  ) {
    try {
      return await this.prisma.user.create({
        data: {
          email: this.normalizeEmail(data.email),
          password: await argon2.hash(data.password),
          fullName: data.fullName.trim(),
          phone: data.phone ?? null,
          type,
          adminRole: adminRole ?? null,
          status: 'active',
        },
      });
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException('Email is already registered');
      }

      throw error;
    }
  }

  private normalizeEmail(email: string) {
    return email.trim().toLowerCase();
  }

  private isUniqueConstraintError(error: unknown): boolean {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    );
  }

  private toSafeUser<T extends { id: bigint; password: string }>(user: T) {
    const { password: _password, ...safeUser } = user;

    return { ...safeUser, id: user.id.toString() };
  }
}
