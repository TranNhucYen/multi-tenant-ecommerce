import { Container, Stack, Text, Title } from '@mantine/core';
import Link from 'next/link';
import { sellerLabels as labels } from '@/features/seller/constants/labels';

export default function StoreNotFound() {
  return (
    <Container py="xl">
      <Stack align="start">
        <Title order={1}>{labels.notFound}</Title>
        <Link href="/seller">
          <Text
            c="teal.8"
            fw={600}
          >
            {labels.stores}
          </Text>
        </Link>
      </Stack>
    </Container>
  );
}
