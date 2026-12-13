import { Table } from '@mantine/core';
import type { ReactNode } from 'react';

export function SellerTable({
  children,
  minWidth,
}: {
  children: ReactNode;
  minWidth: number;
}) {
  return (
    <Table.ScrollContainer
      minWidth={minWidth}
      type="native"
    >
      <Table
        fz="sm"
        horizontalSpacing="md"
        verticalSpacing="sm"
        highlightOnHover
        classNames={{
          thead: 'border-b border-slate-200 bg-slate-100 text-slate-700',
          td: 'align-middle',
        }}
      >
        {children}
      </Table>
    </Table.ScrollContainer>
  );
}
