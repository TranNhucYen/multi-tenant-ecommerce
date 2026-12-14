'use client';

import {
  Badge,
  Button,
  Checkbox,
  Group,
  Modal,
  Paper,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { useMutation } from '@tanstack/react-query';
import { useState, type SubmitEvent } from 'react';
import { readField } from '@/features/orders/api';
import { WriteReview } from '@/features/orders/components/write-review';
import { useDocumentWrite } from '@/features/orders/hooks/use-document-write';
import { sellerApi, storePath } from '@/features/seller/api/client';
import { SellerPageHeader } from '@/features/seller/components/page-header';
import {
  Empty,
  ErrorNotice,
  Pending,
} from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import { useStoreData } from '@/features/seller/hooks/use-store-data';
import { storeSettingsLabels as copy } from '../labels';

type Domain = { id: string; domain: string; isPrimary: boolean };

export function DomainsScreen({ storeId }: { storeId: string }) {
  const domains = useStoreData<Domain[]>(storeId, '/domains');
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<Domain | null>(null);
  const [message, setMessage] = useState('');
  const change = useMutation({
    mutationFn: ({ domain, remove }: { domain: Domain; remove?: boolean }) =>
      sellerApi(
        storePath(storeId, `/domains/${domain.id}`),
        remove ? 'DELETE' : 'PATCH',
        remove ? undefined : { isPrimary: !domain.isPrimary },
      ),
    onSuccess: async (_result, { remove }) => {
      await domains.refetch();
      setDeleting(null);
      setMessage(remove ? copy.domainRemoved : copy.domainUpdated);
    },
    onError: async () => {
      await domains.refetch();
    },
  });

  return (
    <Stack gap="md">
      <SellerPageHeader title={copy.domains}>
        {domains.isSuccess && (
          <Button
            disabled={change.isPending}
            onClick={() => {
              setMessage('');
              setAdding(true);
            }}
          >
            {copy.addDomain}
          </Button>
        )}
      </SellerPageHeader>
      <ErrorNotice error={domains.error ?? (!deleting && change.error)} />
      {domains.isPending && <Pending />}
      {message && (
        <Text
          role="status"
          c="teal"
        >
          {message}
        </Text>
      )}
      {domains.data?.length === 0 && <Empty>{copy.noDomains}</Empty>}
      {domains.data?.map((domain) => (
        <Paper
          key={domain.id}
          withBorder
          p="md"
        >
          <Group justify="space-between">
            <Group
              gap="xs"
              miw={0}
            >
              <Text
                fw={600}
                className="[overflow-wrap:anywhere]"
              >
                {domain.domain}
              </Text>
              {domain.isPrimary && (
                <Badge variant="light">{copy.primary}</Badge>
              )}
            </Group>
            <Group gap="xs">
              <Button
                variant="light"
                disabled={change.isPending}
                onClick={() => {
                  setMessage('');
                  change.mutate({ domain });
                }}
              >
                {domain.isPrimary ? copy.clearPrimary : copy.setPrimary}
              </Button>
              <Button
                color="red"
                variant="subtle"
                disabled={change.isPending}
                onClick={() => {
                  change.reset();
                  setMessage('');
                  setDeleting(domain);
                }}
              >
                {labels.remove}
              </Button>
            </Group>
          </Group>
        </Paper>
      ))}
      {adding && (
        <AddDomain
          storeId={storeId}
          refresh={domains.refetch}
          close={() => setAdding(false)}
          done={() => {
            setAdding(false);
            setMessage(copy.domainAdded);
          }}
        />
      )}
      {deleting && (
        <Modal
          opened
          title={copy.removeDomain}
          onClose={() => {
            if (!change.isPending) setDeleting(null);
          }}
        >
          <Stack gap="sm">
            <Text fw={600}>{deleting.domain}</Text>
            <ErrorNotice error={change.error} />
            <Group>
              <Button
                color="red"
                loading={change.isPending}
                onClick={() =>
                  change.mutate({ domain: deleting, remove: true })
                }
              >
                {copy.removeDomain}
              </Button>
              <Button
                variant="subtle"
                disabled={change.isPending}
                onClick={() => setDeleting(null)}
              >
                {labels.cancel}
              </Button>
            </Group>
          </Stack>
        </Modal>
      )}
    </Stack>
  );
}

function AddDomain({
  storeId,
  refresh,
  close,
  done,
}: {
  storeId: string;
  refresh: () => Promise<unknown>;
  close: () => void;
  done: () => void;
}) {
  const write = useDocumentWrite(storeId, '/domains', 'POST', refresh, done);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    write.submit({
      domain: readField(data, 'domain'),
      isPrimary: data.has('isPrimary'),
    });
  }

  return (
    <Modal
      opened
      title={copy.addDomain}
      onClose={() => {
        if (!write.pending) close();
      }}
    >
      <form onSubmit={submit}>
        <Stack gap="sm">
          <TextInput
            name="domain"
            label={copy.domain}
            description={copy.domainHint}
            maxLength={254}
            disabled={write.pending}
            required
          />
          <Checkbox
            name="isPrimary"
            label={copy.setPrimary}
            disabled={write.pending}
          />
          <WriteReview
            error={write.error}
            uncertain={write.uncertain}
          />
          <Group>
            <Button
              type="submit"
              loading={write.pending}
            >
              {labels.add}
            </Button>
            <Button
              variant="subtle"
              disabled={write.pending}
              onClick={close}
            >
              {labels.cancel}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
