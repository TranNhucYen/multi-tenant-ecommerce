import { Alert, Center, Loader, Text } from '@mantine/core';
import { sellerLabels as labels } from '../constants/labels';

export function ErrorNotice({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <Alert
      color="red"
      role="alert"
    >
      {error instanceof Error ? error.message : labels.unavailable}
    </Alert>
  );
}

export function Pending() {
  return (
    <Center py="xl">
      <Loader aria-label={labels.loading} />
    </Center>
  );
}

export function Empty({ children = labels.empty }: { children?: string }) {
  return (
    <Text
      c="dimmed"
      py="lg"
    >
      {children}
    </Text>
  );
}
