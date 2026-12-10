import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedUser } from '../auth/types/jwt-payload.type';
import { ParsePositiveBigIntIdPipe } from '../authorization/pipes/positive-bigint-id.pipe';
import {
  CreateSupportTicketDto,
  ListAdminSupportTicketsDto,
  ListSupportTicketsDto,
  UpdateSupportTicketStatusDto,
} from './dto/support-ticket.dto';
import { SupportTicketsService } from './support-tickets.service';

type TicketRequest = Request & { authUser: AuthenticatedUser };
const ticketIdPipe = new ParsePositiveBigIntIdPipe('ticketId');

@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('support-tickets')
export class SupportTicketsController {
  constructor(private readonly tickets: SupportTicketsService) {}

  @Post()
  create(
    @Req() { authUser }: TicketRequest,
    @Body() data: CreateSupportTicketDto,
  ) {
    return this.tickets.create(authUser, data);
  }

  @Get()
  list(
    @Req() { authUser }: TicketRequest,
    @Query() query: ListSupportTicketsDto,
  ) {
    return this.tickets.listOwn(authUser, query);
  }

  @Get(':ticketId')
  get(
    @Req() { authUser }: TicketRequest,
    @Param('ticketId', ticketIdPipe) id: bigint,
  ) {
    return this.tickets.getOwn(authUser, id);
  }
}

@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('admin/support-tickets')
export class AdminSupportTicketsController {
  constructor(private readonly tickets: SupportTicketsService) {}

  @Get()
  list(
    @Req() { authUser }: TicketRequest,
    @Query() query: ListAdminSupportTicketsDto,
  ) {
    return this.tickets.listAdmin(authUser, query);
  }

  @Get(':ticketId')
  get(
    @Req() { authUser }: TicketRequest,
    @Param('ticketId', ticketIdPipe) id: bigint,
  ) {
    return this.tickets.getAdmin(authUser, id);
  }

  @Post(':ticketId/claim')
  @HttpCode(200)
  claim(
    @Req() { authUser }: TicketRequest,
    @Param('ticketId', ticketIdPipe) id: bigint,
  ) {
    return this.tickets.claim(authUser, id);
  }

  @Patch(':ticketId/status')
  setStatus(
    @Req() { authUser }: TicketRequest,
    @Param('ticketId', ticketIdPipe) id: bigint,
    @Body() data: UpdateSupportTicketStatusDto,
  ) {
    return this.tickets.setStatus(authUser, id, data);
  }
}
