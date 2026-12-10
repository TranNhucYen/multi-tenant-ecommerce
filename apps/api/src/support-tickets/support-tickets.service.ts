import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/types/jwt-payload.type';
import { AuthorizationService } from '../authorization/authorization.service';
import type {
  Prisma,
  SupportTicket,
  UserStatu,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { lockStoreStatus } from '../stores/assert-active-store';
import type {
  CreateSupportTicketDto,
  ListAdminSupportTicketsDto,
  ListSupportTicketsDto,
  UpdateSupportTicketStatusDto,
} from './dto/support-ticket.dto';

const PAGE_SIZE = 50;
const previousStatus = {
  in_progress: 'resolved',
  resolved: 'in_progress',
  closed: 'resolved',
} as const;

@Injectable()
export class SupportTicketsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authorization: AuthorizationService,
  ) {}

  async create(actor: AuthenticatedUser, data: CreateSupportTicketDto) {
    requireSeller(actor);
    const storeId = data.storeId == null ? null : BigInt(data.storeId);
    return this.prisma.$transaction(
      async (tx) => {
        const reporter = await lockActiveUser(tx, actor.id);
        requireSeller(reporter);

        if (storeId !== null) {
          // Support remains available for suspended stores. The lock also protects RBAC reads.
          await lockStoreStatus(tx, storeId);
          if (
            !(await this.authorization.hasPermissions(
              actor.id,
              storeId,
              ['ticket:create'],
              tx,
            ))
          ) {
            throw new ForbiddenException(
              'You do not have permission to open tickets for this store',
            );
          }
        }

        const ticket = await tx.supportTicket.create({
          data: {
            reporterId: actor.id,
            storeId,
            subject: data.subject,
            description: data.description,
          },
        });
        return toTicketResponse(ticket);
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }

  listOwn(actor: AuthenticatedUser, query: ListSupportTicketsDto) {
    requireSeller(actor);
    return this.list({ ...ticketFilters(query), reporterId: actor.id });
  }

  async getOwn(actor: AuthenticatedUser, id: bigint) {
    requireSeller(actor);
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id, reporterId: actor.id },
    });
    if (!ticket) throw new NotFoundException('Support ticket not found');
    return toTicketResponse(ticket);
  }

  listAdmin(actor: AuthenticatedUser, query: ListAdminSupportTicketsDto) {
    requireSupportAdmin(actor);
    return this.list({
      ...ticketFilters(query),
      assignedTo:
        query.assignment === 'mine'
          ? actor.id
          : query.assignment === 'unassigned'
            ? null
            : undefined,
    });
  }

  async getAdmin(actor: AuthenticatedUser, id: bigint) {
    requireSupportAdmin(actor);
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id },
    });
    if (!ticket) throw new NotFoundException('Support ticket not found');
    return toTicketResponse(ticket);
  }

  async claim(actor: AuthenticatedUser, id: bigint) {
    requireSupportAdmin(actor);
    return this.prisma.$transaction(
      async (tx) => {
        requireSupportAdmin(await lockActiveUser(tx, actor.id));
        const ticket = await lockTicket(tx, id);
        await assertReporterRelationship(tx, ticket);
        if (ticket.status === 'in_progress' && ticket.assignedTo === actor.id)
          return toTicketResponse(ticket);
        if (ticket.status !== 'open' || ticket.assignedTo !== null) {
          throw new ConflictException(
            'Only unassigned open tickets can be claimed',
          );
        }

        return toTicketResponse(
          await tx.supportTicket.update({
            where: { id },
            data: {
              assignedTo: actor.id,
              status: 'in_progress',
              resolvedAt: null,
              updatedAt: new Date(),
            },
          }),
        );
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }

  async setStatus(
    actor: AuthenticatedUser,
    id: bigint,
    { status }: UpdateSupportTicketStatusDto,
  ) {
    requireSupportAdmin(actor);
    return this.prisma.$transaction(
      async (tx) => {
        const role = requireSupportAdmin(await lockActiveUser(tx, actor.id));
        const ticket = await lockTicket(tx, id);
        if (ticket.assignedTo === null)
          throw new ConflictException(
            'Claim the ticket before changing its status',
          );
        if (role === 'operator' && ticket.assignedTo !== actor.id) {
          throw new ForbiddenException(
            'You can only update tickets assigned to you',
          );
        }
        await assertReporterRelationship(tx, ticket);
        if (ticket.status === status) return toTicketResponse(ticket);
        if (ticket.status !== previousStatus[status]) {
          throw new ConflictException(
            `Cannot change a ticket from ${ticket.status} to ${status}`,
          );
        }

        const updatedAt = new Date();
        const resolvedAt =
          status === 'resolved'
            ? updatedAt
            : status === 'closed'
              ? ticket.resolvedAt
              : null;
        return toTicketResponse(
          await tx.supportTicket.update({
            where: { id },
            data: { status, resolvedAt, updatedAt },
          }),
        );
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }

  private async list(where: Prisma.SupportTicketWhereInput) {
    const tickets = await this.prisma.supportTicket.findMany({
      where,
      orderBy: { id: 'desc' },
      take: PAGE_SIZE + 1,
    });
    const items = tickets.slice(0, PAGE_SIZE).map(toTicketResponse);
    return {
      items,
      nextBeforeId: tickets.length > PAGE_SIZE ? items.at(-1)!.id : null,
    };
  }
}

async function lockActiveUser(tx: Prisma.TransactionClient, userId: bigint) {
  const [user] = await tx.$queryRaw<
    (Pick<AuthenticatedUser, 'type' | 'adminRole'> & { status: UserStatu })[]
  >`
    SELECT type::text, admin_role::text AS "adminRole", status::text FROM users
    WHERE id = ${userId} FOR SHARE
  `;
  if (!user || user.status !== 'active')
    throw new ForbiddenException('An active account is required');
  return user;
}

async function lockTicket(tx: Prisma.TransactionClient, id: bigint) {
  const [row] = await tx.$queryRaw<{ id: bigint }[]>`
    SELECT id FROM support_tickets WHERE id = ${id} FOR UPDATE
  `;
  if (!row) throw new NotFoundException('Support ticket not found');
  return tx.supportTicket.findUniqueOrThrow({ where: { id } });
}

async function assertReporterRelationship(
  tx: Prisma.TransactionClient,
  ticket: SupportTicket,
) {
  if (ticket.storeId === null) return;
  await lockStoreStatus(tx, ticket.storeId);
  const member = await tx.storeMember.findUnique({
    where: {
      userId_storeId: { userId: ticket.reporterId, storeId: ticket.storeId },
    },
    select: { userId: true },
  });
  if (!member)
    throw new ConflictException(
      'The reporter does not belong to the ticket store',
    );
}

function requireSeller({ type }: Pick<AuthenticatedUser, 'type'>) {
  if (type !== 'seller')
    throw new ForbiddenException('Seller access is required');
}

function requireSupportAdmin(
  actor: Pick<AuthenticatedUser, 'type' | 'adminRole'>,
) {
  if (actor.type !== 'admin' || !actor.adminRole)
    throw new ForbiddenException('Platform support access is required');
  return actor.adminRole;
}

function ticketFilters(query: ListSupportTicketsDto) {
  return {
    id: query.beforeId ? { lt: BigInt(query.beforeId) } : undefined,
    status: query.status,
    storeId: query.storeId ? BigInt(query.storeId) : undefined,
  };
}

function toTicketResponse({
  id,
  reporterId,
  storeId,
  assignedTo,
  ...ticket
}: SupportTicket) {
  return {
    ...ticket,
    id: id.toString(),
    reporterId: reporterId.toString(),
    storeId: storeId?.toString() ?? null,
    assignedTo: assignedTo?.toString() ?? null,
  };
}
