import { ScrollArea, type ScrollAreaProps } from '@mantine/core';
import type { ReactNode } from 'react';

export function SellerScrollArea({
  label,
  maxHeight,
  children,
}: {
  label: string;
  maxHeight: ScrollAreaProps['mah'];
  children: ReactNode;
}) {
  return (
    <ScrollArea.Autosize
      mah={maxHeight}
      type="auto"
      scrollbars="y"
      scrollbarSize={8}
      offsetScrollbars="present"
      viewportProps={{
        role: 'region',
        'aria-label': label,
        tabIndex: 0,
      }}
    >
      {children}
    </ScrollArea.Autosize>
  );
}
