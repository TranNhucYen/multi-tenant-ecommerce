import { Group, Title } from '@mantine/core';
import type { ReactNode } from 'react';

export function SellerPageHeader({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <Group
      justify="space-between"
      align="center"
      gap="sm"
      mih={44}
      pb="sm"
      className="border-b border-slate-200"
    >
      <Title
        order={1}
        fz={{ base: 26, sm: 30 }}
        fw={700}
        lh={1.25}
        className="min-w-0 tracking-tight [overflow-wrap:anywhere]"
      >
        {title}
      </Title>
      {children}
    </Group>
  );
}
