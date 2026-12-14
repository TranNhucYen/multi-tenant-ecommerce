'use client';

import {
  Button,
  Checkbox,
  Fieldset,
  Group,
  Modal,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type SubmitEvent } from 'react';
import { readField } from '@/features/orders/api';
import { WriteReview } from '@/features/orders/components/write-review';
import { useDocumentWrite } from '@/features/orders/hooks/use-document-write';
import { sellerApi, storePath } from '@/features/seller/api/client';
import { SellerPageHeader } from '@/features/seller/components/page-header';
import {
  Empty,
  ErrorNotice,
  Pending,
} from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import {
  storeQueryKey,
  useStoreData,
} from '@/features/seller/hooks/use-store-data';
import { staffLabels as copy } from '../labels';
import type { Permission, StoreRole } from '../types';

type Editor =
  | { kind: 'add' }
  | { kind: 'name' | 'permissions' | 'delete'; role: StoreRole };
const titles = {
  add: copy.addRole,
  name: copy.editRole,
  permissions: copy.permissions,
  delete: copy.deleteRole,
};

export function RolesScreen({ storeId }: { storeId: string }) {
  const roles = useStoreData<StoreRole[]>(storeId, '/roles');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [message, setMessage] = useState('');

  function open(next: Editor) {
    setMessage('');
    setEditor(next);
  }

  function complete() {
    setMessage(editor?.kind === 'delete' ? copy.roleDeleted : copy.roleSaved);
    setEditor(null);
  }

  return (
    <Stack gap="md">
      <SellerPageHeader title={copy.roles}>
        {roles.isSuccess && (
          <Button onClick={() => open({ kind: 'add' })}>{copy.addRole}</Button>
        )}
      </SellerPageHeader>
      <ErrorNotice error={roles.error} />
      {roles.isPending && <Pending />}
      {message && (
        <Text
          role="status"
          c="teal"
        >
          {message}
        </Text>
      )}
      {roles.data?.length === 0 && <Empty>{copy.noRoles}</Empty>}
      {roles.data?.map((role) => (
        <Paper
          key={role.id}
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
              <Text fw={650}>{role.name}</Text>
              {role.permissions.length ? (
                <details>
                  <summary>
                    {copy.permissions} ({role.permissions.length})
                  </summary>
                  <ul className="list-disc pl-5">
                    {role.permissions.map(({ code, description }) => (
                      <li key={code}>{description ?? code}</li>
                    ))}
                  </ul>
                </details>
              ) : (
                <Text
                  size="sm"
                  c="dimmed"
                >
                  {copy.noPermissions}
                </Text>
              )}
            </Stack>
            {role.code !== 'owner' && (
              <Group gap="xs">
                <Button
                  variant="light"
                  onClick={() => open({ kind: 'name', role })}
                >
                  {copy.editRole}
                </Button>
                <Button
                  variant="default"
                  onClick={() => open({ kind: 'permissions', role })}
                >
                  {copy.permissions}
                </Button>
                <Button
                  variant="subtle"
                  color="red"
                  onClick={() => open({ kind: 'delete', role })}
                >
                  {labels.remove}
                </Button>
              </Group>
            )}
          </Group>
        </Paper>
      ))}
      {editor?.kind === 'delete' && (
        <DeleteRole
          storeId={storeId}
          role={editor.role}
          refresh={roles.refetch}
          close={() => setEditor(null)}
          done={complete}
        />
      )}
      {editor && editor.kind !== 'delete' && (
        <RoleEditor
          storeId={storeId}
          mode={editor.kind}
          role={'role' in editor ? editor.role : undefined}
          refresh={roles.refetch}
          close={() => setEditor(null)}
          done={complete}
        />
      )}
    </Stack>
  );
}

function RoleEditor({
  storeId,
  mode,
  role,
  refresh,
  close,
  done,
}: {
  storeId: string;
  mode: 'add' | 'name' | 'permissions';
  role?: StoreRole;
  refresh: () => Promise<unknown>;
  close: () => void;
  done: () => void;
}) {
  const [selected, setSelected] = useState(
    role?.permissions.map(({ code }) => code) ?? [],
  );
  const catalog = useQuery({
    queryKey: storeQueryKey(storeId, '/permissions'),
    queryFn: () => sellerApi<Permission[]>(storePath(storeId, '/permissions')),
    enabled: mode !== 'name',
  });
  const ready = mode === 'name' || catalog.isSuccess;
  const endpoint = role ? `/roles/${role.id}` : '/roles';
  const write = useDocumentWrite(
    storeId,
    mode === 'permissions' ? endpoint + '/permissions' : endpoint,
    mode === 'add' ? 'POST' : mode === 'name' ? 'PATCH' : 'PUT',
    refresh,
    done,
  );

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready) return;
    const name = readField(new FormData(event.currentTarget), 'name');
    write.submit({
      ...(mode !== 'permissions' && { name }),
      ...(mode !== 'name' && { permissions: selected }),
    });
  }

  return (
    <Modal
      opened
      size="lg"
      title={titles[mode]}
      onClose={() => {
        if (!write.pending) close();
      }}
    >
      <form onSubmit={submit}>
        <Stack gap="sm">
          {mode === 'permissions' ? (
            <Text fw={600}>{role?.name}</Text>
          ) : (
            <TextInput
              name="name"
              label={copy.roleName}
              defaultValue={role?.name}
              maxLength={100}
              disabled={write.pending}
              required
            />
          )}
          {mode !== 'name' && (
            <>
              <ErrorNotice error={catalog.error} />
              {catalog.isPending && <Pending />}
              {catalog.data && (
                <PermissionList
                  permissions={catalog.data}
                  selected={selected}
                  setSelected={setSelected}
                  disabled={write.pending}
                />
              )}
            </>
          )}
          <WriteReview
            error={write.error}
            uncertain={write.uncertain}
          />
          <Group>
            <Button
              type="submit"
              loading={write.pending}
              disabled={!ready}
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

function PermissionList({
  permissions,
  selected,
  setSelected,
  disabled,
}: {
  permissions: Permission[];
  selected: string[];
  setSelected: (codes: string[]) => void;
  disabled: boolean;
}) {
  const [search, setSearch] = useState('');
  const term = search.trim().toLowerCase();
  const visible = permissions.filter(({ code, description }) =>
    [code, description].some((text) => text?.toLowerCase().includes(term)),
  );
  return (
    <Fieldset
      legend={copy.permissions}
      disabled={disabled}
    >
      <Stack gap="sm">
        <TextInput
          label={copy.permissionSearch}
          value={search}
          onChange={(event) => setSearch(event.currentTarget.value)}
        />
        <Checkbox.Group
          value={selected}
          onChange={setSelected}
        >
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            {visible.map(({ code, description }) => (
              <Checkbox
                key={code}
                value={code}
                label={description ?? code}
              />
            ))}
          </SimpleGrid>
        </Checkbox.Group>
        {!visible.length && (
          <Text
            size="sm"
            c="dimmed"
          >
            {copy.noPermissionMatches}
          </Text>
        )}
      </Stack>
    </Fieldset>
  );
}

function DeleteRole({
  storeId,
  role,
  refresh,
  close,
  done,
}: {
  storeId: string;
  role: StoreRole;
  refresh: () => Promise<unknown>;
  close: () => void;
  done: () => void;
}) {
  const remove = useMutation({
    mutationFn: () =>
      sellerApi(storePath(storeId, `/roles/${role.id}`), 'DELETE'),
    onSuccess: async () => {
      await refresh();
      done();
    },
    onError: async () => {
      await refresh();
    },
  });
  return (
    <Modal
      opened
      title={copy.deleteQuestion}
      onClose={() => {
        if (!remove.isPending) close();
      }}
    >
      <Stack gap="sm">
        <Text fw={600}>{role.name}</Text>
        <Text size="sm">{copy.deleteHint}</Text>
        <ErrorNotice error={remove.error} />
        <Group>
          <Button
            color="red"
            loading={remove.isPending}
            onClick={() => remove.mutate()}
          >
            {copy.deleteRole}
          </Button>
          <Button
            variant="subtle"
            disabled={remove.isPending}
            onClick={close}
          >
            {labels.cancel}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
