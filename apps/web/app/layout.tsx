import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import { sellerLabels } from '@/features/seller/constants/labels';
import {
  ColorSchemeScript,
  MantineProvider,
  mantineHtmlProps,
} from '@mantine/core';

const geistSans = localFont({
  src: './fonts/GeistVF.woff',
  variable: '--font-geist-sans',
});
const geistMono = localFont({
  src: './fonts/GeistMonoVF.woff',
  variable: '--font-geist-mono',
});

export const metadata: Metadata = {
  title: sellerLabels.brand,
  description: sellerLabels.subtitle,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="vi"
      {...mantineHtmlProps}
    >
      <head>
        <ColorSchemeScript forceColorScheme="light" />
      </head>
      <body className={`${geistSans.variable} ${geistMono.variable}`}>
        <MantineProvider
          forceColorScheme="light"
          theme={{ primaryColor: 'teal', primaryShade: 8, defaultRadius: 'sm' }}
        >
          {children}
        </MantineProvider>
      </body>
    </html>
  );
}
