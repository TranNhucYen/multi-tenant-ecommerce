'use client';

import {
  Button,
  Container,
  Paper,
  PasswordInput,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { SubmitEvent } from 'react';
import { sellerApi } from '../api/client';
import { sellerLabels as labels } from '../constants/labels';
import { ErrorNotice } from './states';

export function SellerAuth({ mode }: { mode: 'login' | 'register' }) {
  const registering = mode === 'register';
  const router = useRouter();
  const queryClient = useQueryClient();
  const auth = useMutation({
    mutationFn: (fields: Record<string, string>) =>
      sellerApi(`/auth/${mode}`, 'POST', fields),
    onSuccess: () => {
      queryClient.clear();
      router.replace('/seller');
      router.refresh();
    },
  });

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email')).trim().toLowerCase();
    const password = String(form.get('password'));
    const fullName = String(form.get('fullName') ?? '').trim();
    const phone = String(form.get('phone') ?? '').trim();
    auth.mutate(
      registering
        ? { email, password, fullName, ...(phone ? { phone } : {}) }
        : { email, password },
    );
  }

  return (
    <Container
      component="main"
      size={448}
      px="md"
      py={{ base: 44, sm: 72 }}
    >
      <Text
        size="sm"
        c="teal.8"
        fw={750}
        mb="md"
      >
        {labels.brand}
      </Text>
      <Paper
        withBorder
        p={{ base: 'md', sm: 'xl' }}
        radius="md"
      >
        <form onSubmit={submit}>
          <Stack gap="sm">
            <div>
              <Title
                order={1}
                fz={28}
                className="tracking-tight"
              >
                {labels[mode]}
              </Title>
              <Text
                c="dimmed"
                size="sm"
                mt={4}
                mb="xs"
              >
                {registering ? labels.registerPrompt : labels.loginPrompt}
              </Text>
            </div>
            {registering && (
              <TextInput
                label={labels.fullName}
                name="fullName"
                autoComplete="name"
                required
              />
            )}
            <TextInput
              label={labels.email}
              name="email"
              type="email"
              autoComplete="email"
              required
            />
            <PasswordInput
              label={labels.password}
              name="password"
              minLength={registering ? 8 : undefined}
              autoComplete={registering ? 'new-password' : 'current-password'}
              required
            />
            {registering && (
              <TextInput
                label={labels.phone}
                name="phone"
                type="tel"
                autoComplete="tel"
              />
            )}
            <ErrorNotice error={auth.error} />
            <Button
              type="submit"
              mt="xs"
              loading={auth.isPending}
            >
              {labels[mode]}
            </Button>
            <Button
              component={Link}
              href={registering ? '/seller/login' : '/seller/register'}
              variant="subtle"
              size="sm"
            >
              {registering ? labels.login : labels.register}
            </Button>
          </Stack>
        </form>
      </Paper>
    </Container>
  );
}
