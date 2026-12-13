import { Table } from '@mantine/core';
import type { ReactNode } from 'react';

export function SellerTable({
  children,
  minWidth,
  scroll,
}: {
  children: ReactNode;
  minWidth: number;
  scroll?: { label: string; maxHeight: string };
}) {
  return (
    <Table.ScrollContainer
      minWidth={minWidth}
      maxHeight={scroll?.maxHeight}
      type={scroll ? 'scrollarea' : 'native'}
      scrollAreaProps={
        scroll && {
          type: 'auto',
          scrollbarSize: 8,
          offsetScrollbars: 'present',
          viewportProps: {
            role: 'region',
            'aria-label': scroll.label,
            tabIndex: 0,
          },
        }
      }
    >
      <Table
        fz="sm"
        horizontalSpacing="md"
        verticalSpacing="sm"
        highlightOnHover
        stickyHeader={Boolean(scroll)}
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
