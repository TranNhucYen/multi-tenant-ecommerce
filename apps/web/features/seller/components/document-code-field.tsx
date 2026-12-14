import { Button, Stack, TextInput } from '@mantine/core';
import { sellerLabels as labels } from '../constants/labels';
import type { useDocumentCode } from '../hooks/use-document-code';
import { ErrorNotice } from './states';

export function DocumentCodeField({
  label,
  documentCode,
}: {
  label: string;
  documentCode: ReturnType<typeof useDocumentCode>;
}) {
  return (
    <Stack gap="xs">
      <TextInput
        label={label}
        value={documentCode.data?.code ?? ''}
        placeholder={documentCode.isFetching ? labels.loading : undefined}
        aria-busy={documentCode.isFetching}
        readOnly
      />
      {!documentCode.isFetching && documentCode.error && (
        <>
          <ErrorNotice error={documentCode.error} />
          <Button
            type="button"
            variant="light"
            w="fit-content"
            onClick={() => void documentCode.refetch()}
          >
            {labels.retryDocumentCode}
          </Button>
        </>
      )}
    </Stack>
  );
}
