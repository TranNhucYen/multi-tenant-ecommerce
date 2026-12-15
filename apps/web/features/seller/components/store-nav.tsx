'use client';

import { NavLink, Stack, Text } from '@mantine/core';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cashLedgerLabels } from '@/features/cash-ledger/labels';
import { inventoryLabels } from '@/features/inventory/labels';
import { promotionLabels } from '@/features/promotions/labels';
import { purchasingLabels } from '@/features/purchasing/labels';
import { reportLabels } from '@/features/reports/labels';
import { shippingLabels } from '@/features/shipping/labels';
import { staffLabels } from '@/features/staff/labels';
import { storeSettingsLabels } from '@/features/store-settings/labels';
import { supportLabels } from '@/features/support/labels';
import { storePage } from '../api/client';
import { sellerLabels as labels } from '../constants/labels';

const groups = [
  {
    title: labels.salesNavigation,
    links: [
      ['pos', labels.pos],
      ['orders', labels.orders],
      ['promotions', promotionLabels.title],
    ],
  },
  {
    title: labels.catalogNavigation,
    links: [
      ['products', labels.products],
      ['categories', labels.categories],
    ],
  },
  {
    title: inventoryLabels.navigation,
    links: [
      ['inventory', inventoryLabels.title],
      ['stock-checks', inventoryLabels.checks],
      ['suppliers', purchasingLabels.suppliers],
      ['purchase-orders', purchasingLabels.orders],
      ['purchase-returns', purchasingLabels.returns],
    ],
  },
  {
    title: cashLedgerLabels.navigation,
    links: [
      ['cash-ledger', cashLedgerLabels.title],
      ['reports', reportLabels.title],
    ],
  },
  {
    title: staffLabels.navigation,
    links: [
      ['settings/staff', staffLabels.members],
      ['settings/roles', staffLabels.roles],
    ],
  },
  {
    title: labels.settingsNavigation,
    links: [
      ['settings/store', storeSettingsLabels.title],
      ['settings/domains', storeSettingsLabels.domains],
      ['settings/payment-methods', labels.paymentMethods],
      ['settings/shipping-carriers', shippingLabels.carriers],
    ],
  },
  {
    title: supportLabels.navigation,
    links: [['support', supportLabels.store]],
  },
] as const;

export function StoreNav({
  storeId,
  onSelect,
}: {
  storeId: string;
  onSelect: () => void;
}) {
  const pathname = usePathname();
  return (
    <Stack
      gap="lg"
      p="md"
    >
      {groups.map(({ title, links }) => (
        <Stack
          key={title}
          gap={4}
        >
          <Text
            px="sm"
            c="gray.7"
            size="sm"
            fw={800}
          >
            {title}
          </Text>
          {links.map(([section, label]) => {
            const href = storePage(storeId, section);
            const active =
              pathname === href ||
              pathname.startsWith(`${href}/`) ||
              (section === 'purchase-orders' &&
                pathname.startsWith(storePage(storeId, 'purchase-invoices/')));
            return (
              <NavLink
                key={section}
                component={Link}
                href={href}
                label={label}
                active={active}
                onClick={onSelect}
                aria-current={active ? 'page' : undefined}
                variant="subtle"
                vars={() => ({
                  root: { '--nl-bg': 'var(--nl-hover)' },
                  children: {},
                })}
                bdrs="sm"
                px="sm"
                mih={44}
              />
            );
          })}
        </Stack>
      ))}
    </Stack>
  );
}
