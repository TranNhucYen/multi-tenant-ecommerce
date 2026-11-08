import type { Metadata } from 'next';
import '@mantine/core/styles.css';
import './globals.css';
import { MantineProvider, mantineHtmlProps } from '@mantine/core';

export const metadata: Metadata = {
  title: 'Customers',
  description: 'Customer storefront application',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" {...mantineHtmlProps}>
      <body>
        <MantineProvider>{children}</MantineProvider>
      </body>
    </html>
  );
}
