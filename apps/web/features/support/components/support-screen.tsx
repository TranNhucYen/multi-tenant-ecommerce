'use client';

import {
  Badge,
  Button,
  Checkbox,
  Group,
  Modal,
  Paper,
  Select,
  Stack,
  Text,
  TextInput,
  Textarea,
} from '@mantine/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRef, useState, type SubmitEvent } from 'react';
import { isUncertainWrite, readField } from '@/features/orders/api';
import { WriteReview } from '@/features/orders/components/write-review';
import { sellerApi } from '@/features/seller/api/client';
import type { Store } from '@/features/seller/api/types';
import {
  CursorNavigation,
  useCursor,
} from '@/features/seller/components/cursor-navigation';
import { SellerPageHeader } from '@/features/seller/components/page-header';
import {
  Empty,
  ErrorNotice,
  Pending,
} from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import { supportLabels as copy } from '../labels';

type TicketStatus = keyof typeof copy.statuses;
type Ticket = {
  id: string;
  storeId: string | null;
  subject: string;
  description: string | null;
  status: TicketStatus;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
};
type TicketPage = { items: Ticket[]; nextBeforeId: string | null };

const listKey = ['seller', 'support-tickets'];
const dateFormat = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'short',
});
const colors: Record<TicketStatus, string> = {
  open: 'blue',
  in_progress: 'yellow',
  resolved: 'teal',
  closed: 'gray',
};

function TicketStatusBadge({ status }: { status: TicketStatus }) {
  return (
    <Badge
      variant="light"
      color={colors[status]}
    >
      {copy.statuses[status]}
    </Badge>
  );
}

export function SupportScreen({ storeId }: { storeId?: string }) {
  const cursor = useCursor();
  const [status, setStatus] = useState<string | null>(null);
  const [filterStore, setFilterStore] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const stores = useQuery({
    queryKey: ['seller', 'stores'],
    queryFn: () => sellerApi<Store[]>('/stores/mine'),
    enabled: !storeId,
  });
  const storeName = new Map(stores.data?.map(({ id, name }) => [id, name]));
  const scope = storeId ?? filterStore;
  const params = new URLSearchParams();
  if (scope) params.set('storeId', scope);
  if (status) params.set('status', status);
  if (cursor.before) params.set('beforeId', cursor.before);
  const tickets = useQuery({
    queryKey: [...listKey, scope, status, cursor.before],
    queryFn: () =>
      sellerApi<TicketPage>(
        '/support-tickets' + (params.size ? '?' + params : ''),
      ),
  });

  return (
    <Stack gap="md">
      <SellerPageHeader title={storeId ? copy.store : copy.account}>
        <Group gap="xs">
          <Button
            component={Link}
            href={storeId ? '/seller/support' : '/seller'}
            variant="subtle"
          >
            {storeId ? copy.account : labels.back}
          </Button>
          <Button
            onClick={() => {
              setSent(false);
              setCreating(true);
            }}
          >
            {copy.newTicket}
          </Button>
        </Group>
      </SellerPageHeader>
      <Group align="end">
        <Select
          label={copy.status}
          placeholder={copy.filterAll}
          data={Object.entries(copy.statuses).map(([value, label]) => ({
            value,
            label,
          }))}
          value={status}
          onChange={(value) => {
            setStatus(value);
            cursor.reset();
          }}
          clearable
        />
        {!storeId && Boolean(stores.data?.length) && (
          <Select
            label={copy.storeScope}
            placeholder={copy.filterAllStores}
            data={(stores.data ?? []).map(({ id, name }) => ({
              value: id,
              label: name,
            }))}
            value={filterStore}
            onChange={(value) => {
              setFilterStore(value);
              cursor.reset();
            }}
            clearable
            searchable
          />
        )}
      </Group>
      {sent && (
        <Text
          role="status"
          c="teal"
        >
          {copy.sent}
        </Text>
      )}
      <ErrorNotice error={tickets.error ?? (!storeId && stores.error)} />
      {tickets.isPending && <Pending />}
      {tickets.data?.items.length === 0 && <Empty>{copy.noTickets}</Empty>}
      {tickets.data?.items.map((ticket) => (
        <Paper
          key={ticket.id}
          withBorder
          p="md"
        >
          <Group
            justify="space-between"
            align="start"
          >
            <Stack
              gap="xs"
              miw={0}
            >
              <Group gap="xs">
                <Text
                  fw={650}
                  className="[overflow-wrap:anywhere]"
                >
                  {ticket.subject}
                </Text>
                <TicketStatusBadge status={ticket.status} />
              </Group>
              <Text
                size="sm"
                c="dimmed"
              >
                {[
                  !storeId &&
                    (ticket.storeId
                      ? (storeName.get(ticket.storeId) ?? copy.storeScope)
                      : copy.accountScope),
                  dateFormat.format(new Date(ticket.createdAt)),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </Stack>
            <Button
              variant="light"
              onClick={() => setDetail(ticket.id)}
            >
              {copy.details}
            </Button>
          </Group>
        </Paper>
      ))}
      <CursorNavigation
        cursor={cursor}
        next={tickets.data?.nextBeforeId}
      />
      {creating && (
        <CreateTicket
          storeId={storeId}
          close={() => setCreating(false)}
          done={(ticket) => {
            setCreating(false);
            setSent(true);
            setDetail(ticket.id);
          }}
        />
      )}
      {detail && (
        <TicketDetails
          key={detail}
          ticketId={detail}
          close={() => setDetail(null)}
        />
      )}
    </Stack>
  );
}

function CreateTicket({
  storeId,
  close,
  done,
}: {
  storeId?: string;
  close: () => void;
  done: (ticket: Ticket) => void;
}) {
  const client = useQueryClient();
  const inFlight = useRef(false);
  const write = useMutation({
    mutationFn: (data: { subject: string; description: string }) =>
      sellerApi<Ticket>('/support-tickets', 'POST', { ...data, storeId }),
    onSuccess: async (ticket) => {
      await client.invalidateQueries({ queryKey: listKey });
      done(ticket);
    },
    onError: async (error) => {
      if (isUncertainWrite(error))
        await client.invalidateQueries({ queryKey: listKey });
    },
    onSettled: () => {
      inFlight.current = false;
    },
  });
  const uncertain = write.isError && isUncertainWrite(write.error);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const data = new FormData(event.currentTarget);
    if (uncertain && !data.has('checked')) return;
    inFlight.current = true;
    write.mutate({
      subject: readField(data, 'subject'),
      description: readField(data, 'description'),
    });
  }

  return (
    <Modal
      opened
      title={copy.newTicket}
      onClose={() => {
        if (!write.isPending) close();
      }}
    >
      <form onSubmit={submit}>
        <Stack gap="sm">
          <TextInput
            name="subject"
            label={copy.subject}
            maxLength={200}
            required
            disabled={write.isPending}
          />
          <Textarea
            name="description"
            label={copy.description}
            maxLength={5000}
            minRows={4}
            required
            disabled={write.isPending}
          />
          <WriteReview
            error={write.error}
            uncertain={uncertain}
          />
          {uncertain && (
            <Checkbox
              name="checked"
              label={copy.checkBeforeRetry}
              required
            />
          )}
          <Group>
            <Button
              type="submit"
              loading={write.isPending}
            >
              {copy.newTicket}
            </Button>
            <Button
              variant="subtle"
              disabled={write.isPending}
              onClick={close}
            >
              {labels.cancel}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

function TicketDetails({
  ticketId,
  close,
}: {
  ticketId: string;
  close: () => void;
}) {
  const ticket = useQuery({
    queryKey: ['seller', 'support-ticket', ticketId],
    queryFn: () => sellerApi<Ticket>(`/support-tickets/${ticketId}`),
  });

  return (
    <Modal
      opened
      title={copy.details}
      onClose={close}
    >
      <Stack gap="sm">
        <ErrorNotice error={ticket.error} />
        {ticket.isPending && <Pending />}
        {ticket.data && (
          <>
            <Group justify="space-between">
              <Text fw={650}>{ticket.data.subject}</Text>
              <TicketStatusBadge status={ticket.data.status} />
            </Group>
            <Text
              size="sm"
              className="whitespace-pre-wrap [overflow-wrap:anywhere]"
            >
              {ticket.data.description}
            </Text>
            <Stack
              gap={4}
              c="dimmed"
            >
              <Text size="sm">
                {copy.openedAt} ·{' '}
                {dateFormat.format(new Date(ticket.data.createdAt))}
              </Text>
              <Text size="sm">
                {copy.updatedAt} ·{' '}
                {dateFormat.format(new Date(ticket.data.updatedAt))}
              </Text>
              {ticket.data.resolvedAt && (
                <Text size="sm">
                  {copy.resolvedAt} ·{' '}
                  {dateFormat.format(new Date(ticket.data.resolvedAt))}
                </Text>
              )}
            </Stack>
          </>
        )}
      </Stack>
    </Modal>
  );
}
