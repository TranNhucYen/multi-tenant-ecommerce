import { randomBytes } from 'node:crypto';
import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  type OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import type { Prisma } from '../generated/prisma/client';
import { isPrismaError, PrismaErrorCode } from '../prisma/prisma-error';
import { PrismaService } from '../prisma/prisma.service';
import { assertActiveStore } from '../stores/assert-active-store';
import { CustomerTokensService } from './customer-tokens.service';
import type {
  LoginCustomerDto,
  RegisterCustomerDto,
} from './dto/customer-auth.dto';

const customerProfile = {
  id: true,
  storeId: true,
  fullName: true,
  email: true,
} satisfies Prisma.CustomerSelect;
type CustomerProfile = Prisma.CustomerGetPayload<{
  select: typeof customerProfile;
}>;
type CustomerCredentials = CustomerProfile & {
  password: string | null;
  status: string;
  isDefault: boolean;
};
@Injectable()
export class CustomerAuthService implements OnModuleInit {
  private dummyPasswordHash!: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: CustomerTokensService,
  ) {}

  async onModuleInit() {
    // Use the same Argon2 defaults as registration for comparable verification times.
    this.dummyPasswordHash = await argon2.hash(randomBytes(16).toString('hex'));
  }

  async register(storeId: bigint, data: RegisterCustomerDto) {
    const password = await argon2.hash(data.password);
    try {
      const customer = await this.prisma.$transaction(async (tx) => {
        await assertActiveStore(tx, storeId);
        const group = await tx.customerGroup.findFirst({
          where: { storeId, isDefault: true },
          select: { id: true },
        });
        if (!group)
          throw new InternalServerErrorException(
            'Default customer group is missing',
          );
        return tx.customer.create({
          data: {
            storeId,
            customerGroupId: group.id,
            email: data.email,
            password,
            fullName: data.fullName,
          },
          select: customerProfile,
        });
      });
      return this.authenticate(customer);
    } catch (error) {
      if (isPrismaError(error, PrismaErrorCode.UniqueConstraint)) {
        throw new ConflictException(
          'Email is already associated with a customer in this store',
        );
      }
      throw error;
    }
  }

  async login(storeId: bigint, data: LoginCustomerDto) {
    const customer = await findCustomerByEmail(
      this.prisma,
      storeId,
      data.email,
    );
    const passwordMatches = await argon2.verify(
      customer?.password ?? this.dummyPasswordHash,
      data.password,
    );
    if (
      !customer?.password ||
      !passwordMatches ||
      customer.status !== 'active' ||
      customer.isDefault
    ) {
      throw new UnauthorizedException('Email or password is incorrect');
    }
    return this.authenticate(customer);
  }

  async refresh(storeId: bigint, token: string) {
    const customer = await this.readAccount(storeId, token, 'customer-refresh');
    return this.authenticate(customer);
  }

  async profile(storeId: bigint, accessToken: string) {
    const customer = await this.readAccount(
      storeId,
      accessToken,
      'customer-access',
    );
    return toCustomerProfile(customer);
  }

  private async readAccount(
    storeId: bigint,
    token: string,
    type: 'customer-access' | 'customer-refresh',
  ) {
    const { sub } = await this.tokens.readSession(token, storeId, type);
    const customer = await this.prisma.customer.findUnique({
      where: {
        id_storeId: { id: BigInt(sub), storeId },
        status: 'active',
        isDefault: false,
        password: { not: null },
      },
      select: customerProfile,
    });
    if (!customer)
      throw new UnauthorizedException('Customer account is not active');
    return customer;
  }

  private async authenticate(customer: CustomerProfile) {
    return {
      ...(await this.tokens.session(customer.id, customer.storeId)),
      customer: toCustomerProfile(customer),
    };
  }
}

async function findCustomerByEmail(
  tx: Prisma.TransactionClient,
  storeId: bigint,
  email: string,
) {
  const [customer] = await tx.$queryRaw<CustomerCredentials[]>`
    SELECT id, store_id AS "storeId", full_name AS "fullName", email, password, status::text, is_default AS "isDefault"
    FROM customers
    WHERE store_id = ${storeId} AND lower(email) = ${email}
  `;
  return customer;
}

function toCustomerProfile({ id, storeId, fullName, email }: CustomerProfile) {
  return { id: id.toString(), storeId: storeId.toString(), fullName, email };
}
