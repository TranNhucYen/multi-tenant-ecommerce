'use client';

import {
  Badge,
  Button,
  Group,
  Modal,
  Paper,
  Select,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { useState, type SubmitEvent } from 'react';
import { idPattern, readField } from '@/features/orders/api';
import { WriteReview } from '@/features/orders/components/write-review';
import { useDocumentWrite } from '@/features/orders/hooks/use-document-write';
import { SellerApiError } from '@/features/seller/api/client';
import { SellerPageHeader } from '@/features/seller/components/page-header';
import {
  Empty,
  ErrorNotice,
  Pending,
} from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import { useStoreData } from '@/features/seller/hooks/use-store-data';
import { staffLabels as copy } from '../labels';
import type { StoreMember, StoreRole } from '../types';

type Action =
  { kind: 'add' } | { kind: 'role' | 'status'; member: StoreMember };

const titles = {
  add: copy.addMember,
  role: copy.changeRole,
  status: copy.changeStatus,
};

export function MembersScreen({ storeId }: { storeId: string }) {
  const members = useStoreData<StoreMember[]>(storeId, '/members');
  const [action, setAction] = useState<Action | null>(null);
  const [message, setMessage] = useState('');

  function open(next: Action) {
    setMessage('');
    setAction(next);
  }

  return (
    <Stack gap="md">
      <SellerPageHeader title={copy.members}>
        {members.isSuccess && (
          <Button onClick={() => open({ kind: 'add' })}>
            {copy.addMember}
          </Button>
        )}
      </SellerPageHeader>
      <ErrorNotice error={members.error} />
      {members.isPending && <Pending />}
      {message && (
        <Text
          role="status"
          c="teal"
        >
          {message}
        </Text>
      )}
      {members.data?.length === 0 && <Empty>{copy.noMembers}</Empty>}
      {members.data?.map((member) => (
        <Paper
          key={member.user.id}
          withBorder
          p="md"
        >
          <Group
            justify="space-between"
            align="start"
          >
            <Stack
              gap={3}
              miw={0}
            >
              <Group gap="xs">
                <Text fw={650}>{member.user.fullName}</Text>
                <Badge
                  variant="light"
                  color={member.status === 'active' ? 'teal' : 'gray'}
                >
                  {labels[member.status]}
                </Badge>
              </Group>
              <Text
                size="sm"
                className="[overflow-wrap:anywhere]"
              >
                {[member.user.email, member.user.phone]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              <Text
                size="sm"
                c="dimmed"
              >
                {member.role.name}
              </Text>
            </Stack>
            {member.role.code !== 'owner' && (
              <Group gap="xs">
                <Button
                  variant="light"
                  onClick={() => open({ kind: 'role', member })}
                >
                  {copy.changeRole}
                </Button>
                <Button
                  variant="default"
                  onClick={() => open({ kind: 'status', member })}
                >
                  {copy.changeStatus}
                </Button>
              </Group>
            )}
          </Group>
        </Paper>
      ))}
      {action && (
        <MemberEditor
          storeId={storeId}
          action={action}
          refresh={members.refetch}
          close={() => setAction(null)}
          done={() => {
            setMessage(
              action.kind === 'add' ? copy.memberAdded : copy.memberSaved,
            );
            setAction(null);
          }}
        />
      )}
    </Stack>
  );
}

function MemberEditor({
  storeId,
  action,
  refresh,
  close,
  done,
}: {
  storeId: string;
  action: Action;
  refresh: () => Promise<unknown>;
  close: () => void;
  done: () => void;
}) {
  const member = 'member' in action ? action.member : undefined;
  const write = useDocumentWrite(
    storeId,
    member ? `/members/${member.user.id}/${action.kind}` : '/members',
    member ? 'PATCH' : 'POST',
    refresh,
    done,
  );

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    if (action.kind === 'status') {
      const status = readField(fields, 'status');
      if (status && status !== action.member.status) write.submit({ status });
      return;
    }
    const roleId = readField(fields, 'roleId');
    if (!roleId || roleId === member?.role.id) return;
    if (action.kind === 'add') {
      write.submit({ roleId, userId: readField(fields, 'userId') });
    } else {
      write.submit({ roleId });
    }
  }

  return (
    <Modal
      opened
      title={titles[action.kind]}
      onClose={() => {
        if (!write.pending) close();
      }}
    >
      <form onSubmit={submit}>
        <Stack gap="sm">
          {member && (
            <Text
              size="sm"
              fw={600}
            >
              {member.user.fullName}
            </Text>
          )}
          {action.kind === 'add' && (
            <TextInput
              name="userId"
              label={copy.userId}
              description={copy.userIdHint}
              inputMode="numeric"
              pattern={idPattern}
              required
              disabled={write.pending}
            />
          )}
          {action.kind === 'status' ? (
            <Select
              name="status"
              label={copy.status}
              defaultValue={action.member.status}
              data={[
                { value: 'active', label: labels.active },
                { value: 'inactive', label: labels.inactive },
              ]}
              allowDeselect={false}
              disabled={write.pending}
            />
          ) : (
            <RoleSelect
              storeId={storeId}
              current={member?.role.id}
              disabled={write.pending}
            />
          )}
          <WriteReview
            error={write.error}
            uncertain={write.uncertain}
          />
          <Group>
            <Button
              type="submit"
              loading={write.pending}
            >
              {labels.save}
            </Button>
            <Button
              variant="subtle"
              onClick={close}
              disabled={write.pending}
            >
              {labels.cancel}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

function RoleSelect({
  storeId,
  current,
  disabled,
}: {
  storeId: string;
  current?: string;
  disabled: boolean;
}) {
  const roles = useStoreData<StoreRole[]>(storeId, '/roles');
  const forbidden =
    roles.error instanceof SellerApiError && roles.error.status === 403;
  if (forbidden) {
    return (
      <TextInput
        name="roleId"
        label={copy.roleId}
        description={copy.roleIdHint}
        inputMode="numeric"
        pattern={idPattern}
        defaultValue={current}
        disabled={disabled}
        required
      />
    );
  }
  if (roles.isPending) return <Pending />;
  if (roles.error) return <ErrorNotice error={roles.error} />;
  const choices = (roles.data ?? []).filter(({ code }) => code !== 'owner');
  return (
    <Select
      name="roleId"
      label={copy.role}
      defaultValue={current}
      data={choices.map(({ id, name }) => ({ value: id, label: name }))}
      description={choices.length ? undefined : copy.noAssignableRoles}
      disabled={disabled || !choices.length}
      searchable
      required
    />
  );
}
