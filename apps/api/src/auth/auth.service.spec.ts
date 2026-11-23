import { describe, expect, it, jest } from '@jest/globals';

import { AuthService } from './auth.service';

describe('AuthService', () => {
  it('registers an active seller and returns tokens without the password', async () => {
    const user = {
      id: 1n,
      email: 'seller@example.com',
      password: 'hashed-password',
      fullName: 'Seller One',
      phone: null,
      type: 'seller' as const,
      adminRole: null,
      status: 'active' as const,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const createUser = jest
      .fn<(args: unknown) => Promise<typeof user>>()
      .mockResolvedValue(user);
    const signAsync = jest
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce('access-token')
      .mockResolvedValueOnce('refresh-token');
    const prisma = {
      user: {
        create: createUser,
      },
    };
    const jwtService = {
      signAsync,
    };
    const configService = {
      getOrThrow: jest.fn().mockReturnValue('secret'),
      get: jest.fn().mockReturnValue(undefined),
    };
    const service = new AuthService(
      prisma as never,
      jwtService as never,
      configService as never,
    );

    const result = await service.registerSeller({
      fullName: 'Seller One',
      email: 'SELLER@EXAMPLE.COM',
      password: 'password1',
    });

    expect(createUser).toHaveBeenCalledWith({
      data: expect.objectContaining({
        email: 'seller@example.com',
        fullName: 'Seller One',
        type: 'seller',
        adminRole: null,
        status: 'active',
      }),
    });
    expect(result).toMatchObject({
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      user: { id: '1', email: 'seller@example.com' },
    });
    expect(result.user).not.toHaveProperty('password');
  });
});
