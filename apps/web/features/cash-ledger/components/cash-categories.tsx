'use client';

import {
  Button,
  Group,
  Modal,
  Paper,
  Stack,
  Table,
  Text,
  TextInput,
} from '@mantine/core';
import Link from 'next/link';
import { useState, type SubmitEvent } from 'react';
import { readField } from '@/features/orders/api';
import { WriteReview } from '@/features/orders/components/write-review';
import { useDocumentWrite } from '@/features/orders/hooks/use-document-write';
import { storePage } from '@/features/seller/api/client';
import { SellerPageHeader } from '@/features/seller/components/page-header';
import { SellerTable } from '@/features/seller/components/seller-table';
import {
  Empty,
  ErrorNotice,
  Pending,
} from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import { useStoreData } from '@/features/seller/hooks/use-store-data';
import { useCashLedgerRefresh } from '../hooks/use-cash-ledger-refresh';
import { cashLedgerLabels as copy } from '../labels';
import type { CashCategory } from '../types';

export function CashCategoriesScreen({ storeId }: { storeId: string }) {
  const categories = useStoreData<CashCategory[]>(
    storeId,
    '/cash-ledger/categories',
  );
  const [editor, setEditor] = useState<'new' | CashCategory>();
  const [saved, setSaved] = useState(false);

  return (
    <Stack
      gap="md"
      maw={880}
      mx="auto"
    >
      <SellerPageHeader title={copy.categories}>
        <Button
          component={Link}
          href={storePage(storeId, 'cash-ledger')}
          variant="subtle"
        >
          {labels.back}
        </Button>
        {categories.isSuccess && (
          <Button
            onClick={() => {
              setSaved(false);
              setEditor('new');
            }}
          >
            {copy.addCategory}
          </Button>
        )}
      </SellerPageHeader>
      <ErrorNotice error={categories.error} />
      {categories.isPending && <Pending />}
      {saved && (
        <Text
          c="teal"
          role="status"
        >
          {copy.categorySaved}
        </Text>
      )}
      {categories.data &&
        (categories.data.length ? (
          <Paper withBorder>
            <SellerTable minWidth={320}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{copy.categoryName}</Table.Th>
                  <Table.Th ta="right">{labels.actions}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {categories.data.map((category) => (
                  <Table.Tr key={category.id}>
                    <Table.Td>{category.name}</Table.Td>
                    <Table.Td ta="right">
                      <Button
                        variant="subtle"
                        onClick={() => {
                          setSaved(false);
                          setEditor(category);
                        }}
                      >
                        {copy.renameCategory}
                      </Button>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </SellerTable>
          </Paper>
        ) : (
          <Empty />
        ))}
      {editor && (
        <CategoryModal
          key={editor === 'new' ? editor : editor.id}
          storeId={storeId}
          category={editor === 'new' ? undefined : editor}
          close={() => setEditor(undefined)}
          done={() => {
            setEditor(undefined);
            setSaved(true);
          }}
        />
      )}
    </Stack>
  );
}

function CategoryModal({
  storeId,
  category,
  close,
  done,
}: {
  storeId: string;
  category?: CashCategory;
  close: () => void;
  done: () => void;
}) {
  const endpoint = '/cash-ledger/categories';
  const refresh = useCashLedgerRefresh(storeId);
  const write = useDocumentWrite(
    storeId,
    category ? `${endpoint}/${category.id}` : endpoint,
    category ? 'PATCH' : 'POST',
    refresh,
    done,
  );

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = readField(new FormData(event.currentTarget), 'name');
    if (name && !write.pending) write.submit({ name });
  }
  return (
    <Modal
      opened
      onClose={() => {
        if (!write.pending) close();
      }}
      withCloseButton={!write.pending}
      closeOnClickOutside={!write.pending}
      closeOnEscape={!write.pending}
      title={category ? copy.renameCategory : copy.addCategory}
      closeButtonProps={{ 'aria-label': copy.close }}
    >
      <form onSubmit={submit}>
        <Stack gap="sm">
          <TextInput
            name="name"
            label={copy.categoryName}
            defaultValue={category?.name}
            maxLength={100}
            pattern=".*\S.*"
            disabled={write.pending}
            required
          />
          <WriteReview
            error={write.error}
            uncertain={write.uncertain}
          />
          <Group justify="end">
            <Button
              variant="default"
              disabled={write.pending}
              onClick={close}
            >
              {labels.cancel}
            </Button>
            <Button
              type="submit"
              loading={write.pending}
            >
              {labels.save}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
