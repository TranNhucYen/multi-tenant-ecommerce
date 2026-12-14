'use client';

import { Button, Group } from '@mantine/core';
import { useState } from 'react';
import { sellerLabels as copy } from '../constants/labels';

export function useCursor() {
  const [history, setHistory] = useState<string[]>([]);
  return {
    before: history.at(-1),
    back:
      history.length > 0
        ? () => setHistory((items) => items.slice(0, -1))
        : undefined,
    next: (id: string) => setHistory((items) => [...items, id]),
    reset: () => setHistory([]),
  };
}

export function CursorNavigation({
  cursor,
  next,
}: {
  cursor: ReturnType<typeof useCursor>;
  next?: string | null;
}) {
  if (!cursor.back && !next) return null;
  return (
    <Group justify="end">
      <Button
        variant="default"
        disabled={!cursor.back}
        onClick={cursor.back}
      >
        {copy.previous}
      </Button>
      <Button
        variant="default"
        disabled={!next}
        onClick={() => {
          if (next) cursor.next(next);
        }}
      >
        {copy.next}
      </Button>
    </Group>
  );
}
