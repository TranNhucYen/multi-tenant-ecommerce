'use client';

import { Button, Group, Modal, Stack } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { sellerApi } from '../api/client';
import { sellerLabels as labels } from '../constants/labels';
import { ErrorNotice } from './states';

export function Logout() {
  const [opened, { open, close }] = useDisclosure();
  const router = useRouter();
  const client = useQueryClient();
  const logout = useMutation({
    mutationFn: () => sellerApi('/auth/logout', 'POST'),
    onSuccess: () => {
      client.clear();
      router.replace('/seller/login');
      router.refresh();
      close();
    },
  });

  return (
    <>
      <Button
        size="xs"
        variant="subtle"
        color="gray"
        aria-haspopup="dialog"
        onClick={() => {
          logout.reset();
          open();
        }}
      >
        {labels.logout}
      </Button>
      <Modal
        opened={opened}
        onClose={close}
        title={labels.logoutConfirmation}
        size="sm"
        centered
        withCloseButton={false}
        closeOnClickOutside={!logout.isPending}
        closeOnEscape={!logout.isPending}
      >
        <Stack gap="sm">
          <ErrorNotice error={logout.error} />
          <Group justify="flex-end">
            <Button
              variant="default"
              data-autofocus
              disabled={logout.isPending}
              onClick={close}
            >
              {labels.cancel}
            </Button>
            <Button
              loading={logout.isPending}
              onClick={() => logout.mutate()}
            >
              {labels.logout}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
