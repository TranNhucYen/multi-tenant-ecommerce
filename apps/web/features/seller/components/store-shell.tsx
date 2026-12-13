'use client';

import {
  Anchor,
  AppShell,
  Burger,
  Container,
  Group,
  ScrollArea,
  Stack,
  Text,
} from '@mantine/core';
import { useDisclosure, useMediaQuery, useReducedMotion } from '@mantine/hooks';
import Link from 'next/link';
import { useId, useRef, type ReactNode } from 'react';
import { sellerLabels as labels } from '../constants/labels';
import { Logout } from './logout';
import { StoreNav } from './store-nav';

const sidebarBreakpoint = '64em';

export function StoreShell({
  storeId,
  storeName,
  children,
}: {
  storeId: string;
  storeName: string;
  children: ReactNode;
}) {
  const [opened, { toggle, close }] = useDisclosure();
  const desktop = useMediaQuery(`(min-width: ${sidebarBreakpoint})`);
  const reducedMotion = useReducedMotion();
  const burger = useRef<HTMLButtonElement>(null);
  const navbarId = useId();
  const mobileMenu = opened && !desktop;

  function closeMenu() {
    if (!opened) return;
    close();
    if (!desktop) burger.current?.focus();
  }

  return (
    <AppShell
      layout="alt"
      className="seller-shell"
      transitionDuration={reducedMotion ? 0 : 180}
      header={{ height: 64 }}
      navbar={{
        width: 224,
        breakpoint: sidebarBreakpoint,
        collapsed: { mobile: !opened },
      }}
      classNames={{
        navbar:
          'max-lg:top-[var(--app-shell-header-offset)] max-lg:h-[calc(100dvh-var(--app-shell-header-offset))]',
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') closeMenu();
      }}
    >
      {!mobileMenu && (
        <a
          href="#seller-main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[150] focus:rounded-sm focus:bg-white focus:px-4 focus:py-2 focus:text-teal-900"
        >
          {labels.toMainContent}
        </a>
      )}
      <AppShell.Header>
        <Group
          justify="space-between"
          wrap="nowrap"
          h="100%"
          gap="sm"
          px={{ base: 'md', lg: 'xl' }}
        >
          <Group
            wrap="nowrap"
            gap="sm"
            miw={0}
          >
            <Burger
              ref={burger}
              opened={opened}
              onClick={toggle}
              size="sm"
              w={44}
              h={44}
              aria-label={opened ? labels.closeMenu : labels.openMenu}
              aria-expanded={opened}
              aria-controls={navbarId}
              className="shrink-0 lg:hidden"
            />
            <Stack
              gap={1}
              miw={0}
            >
              <Text
                fw={650}
                size="sm"
                truncate="end"
              >
                {storeName}
              </Text>
              <Anchor
                component={Link}
                href="/seller"
                size="xs"
                fw={500}
                w="fit-content"
              >
                {labels.switchStore}
              </Anchor>
            </Stack>
          </Group>
          <Logout />
        </Group>
      </AppShell.Header>
      <AppShell.Navbar
        id={navbarId}
        aria-label={labels.subtitle}
        className={opened ? undefined : 'max-lg:invisible'}
      >
        <Anchor
          component={Link}
          href="/seller"
          size="sm"
          fw={700}
          c="dark"
          underline="never"
          px="lg"
          className="hidden h-16 shrink-0 items-center border-b border-slate-200 lg:flex"
        >
          {labels.brand}
        </Anchor>
        <AppShell.Section
          grow
          component={ScrollArea}
          type="auto"
          scrollbars="y"
          scrollbarSize={6}
          offsetScrollbars="present"
          mih={0}
        >
          <StoreNav
            storeId={storeId}
            onSelect={closeMenu}
          />
        </AppShell.Section>
      </AppShell.Navbar>
      <AppShell.Main
        id="seller-main"
        tabIndex={-1}
        inert={mobileMenu}
      >
        <Container
          size={1440}
          w="100%"
          miw={0}
          px={{ base: 'md', sm: 'lg', lg: 'xl' }}
          py={{ base: 'lg', lg: 'xl' }}
        >
          {children}
        </Container>
      </AppShell.Main>
    </AppShell>
  );
}
