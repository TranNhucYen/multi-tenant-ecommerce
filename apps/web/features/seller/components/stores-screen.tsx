'use client';

import {
  Badge,
  Button,
  Container,
  Group,
  Paper,
  ScrollArea,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { SubmitEvent } from 'react';
import { supportLabels } from '@/features/support/labels';
import { sellerApi, storePage } from '../api/client';
import type { Store } from '../api/types';
import { sellerLabels as labels } from '../constants/labels';
import { Logout } from './logout';
import { SellerPageHeader } from './page-header';
import { Empty, ErrorNotice, Pending } from './states';

const storesKey = ['seller', 'stores'];

export function StoresScreen() {
  const router = useRouter();
  const client = useQueryClient();
  const stores = useQuery({
    queryKey: storesKey,
    queryFn: () => sellerApi<Store[]>('/stores/mine'),
  });
  const create = useMutation({
    mutationFn: (fields: Record<string, string>) =>
      sellerApi<Store>('/stores', 'POST', fields),
    onSuccess: (store) => {
      void client.invalidateQueries({ queryKey: storesKey });
      router.push(storePage(store.id, 'products'));
    },
  });

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(
      Array.from(new FormData(event.currentTarget))
        .map(([key, value]) => [key, String(value).trim()])
        .filter(([, value]) => value),
    );
    create.mutate(fields);
  }

  return (
    <Container
      component="main"
      size={1100}
      py={{ base: 'lg', sm: 'xl' }}
    >
      <Stack gap="md">
        <SellerPageHeader title={labels.stores}>
          <Group gap="xs">
            <Button
              variant="subtle"
              component={Link}
              href="/seller/support"
            >
              {supportLabels.account}
            </Button>
            <Logout />
          </Group>
        </SellerPageHeader>
        <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_minmax(310px,36%)]">
          <Stack
            gap="sm"
            miw={0}
          >
            {stores.isPending && <Pending />}
            <ErrorNotice error={stores.error} />
            {stores.data?.length === 0 && (
              <Paper
                withBorder
                px="md"
              >
                <Empty>{labels.noStores}</Empty>
              </Paper>
            )}
            {stores.data && stores.data.length > 0 && (
              <ScrollArea.Autosize
                mah={{ base: 'min(28rem, 55dvh)', md: 'min(36rem, 70dvh)' }}
                type="auto"
                scrollbars="y"
                scrollbarSize={8}
                offsetScrollbars="present"
                viewportProps={{
                  role: 'region',
                  'aria-label': labels.stores,
                  tabIndex: 0,
                }}
              >
                <Stack gap="sm">
                  {stores.data.map((store) => (
                    <Paper
                      key={store.id}
                      withBorder
                      p="md"
                    >
                      <Group
                        justify="space-between"
                        gap="xs"
                      >
                        <Stack
                          gap={2}
                          miw={0}
                          className="[overflow-wrap:anywhere]"
                        >
                          <Group
                            gap={6}
                            align="center"
                          >
                            <Text
                              size="sm"
                              fw={650}
                            >
                              {store.name}
                            </Text>
                            {store.role && (
                              <Badge
                                size="xs"
                                color="gray"
                                variant="light"
                                tt="none"
                              >
                                {store.role.name}
                              </Badge>
                            )}
                          </Group>
                          <Text
                            size="xs"
                            c="dimmed"
                          >
                            {store.slug}
                          </Text>
                        </Stack>
                        <Button
                          component={Link}
                          href={storePage(store.id, 'products')}
                          variant="light"
                          size="xs"
                        >
                          {labels.openStore}
                        </Button>
                      </Group>
                    </Paper>
                  ))}
                </Stack>
              </ScrollArea.Autosize>
            )}
          </Stack>
          <Paper
            withBorder
            p="md"
          >
            <form onSubmit={submit}>
              <Stack
                gap="sm"
                align="stretch"
              >
                <Title
                  order={2}
                  fz="lg"
                >
                  {labels.createStore}
                </Title>
                <TextInput
                  name="name"
                  label={labels.storeName}
                  maxLength={150}
                  required
                />
                <TextInput
                  name="slug"
                  label={labels.storeSlug}
                  description={labels.slugHint}
                  pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                  minLength={3}
                  maxLength={100}
                  required
                />
                <SimpleGrid cols={{ base: 1, sm: 2 }}>
                  <TextInput
                    name="phone"
                    label={labels.phone}
                    maxLength={30}
                  />
                  <TextInput
                    name="email"
                    label={labels.email}
                    type="email"
                  />
                </SimpleGrid>
                <TextInput
                  name="address"
                  label={labels.address}
                  maxLength={500}
                />
                <ErrorNotice error={create.error} />
                <Button
                  type="submit"
                  mt="xs"
                  loading={create.isPending}
                >
                  {labels.createStore}
                </Button>
              </Stack>
            </form>
          </Paper>
        </div>
      </Stack>
    </Container>
  );
}
