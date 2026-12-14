import { Alert, Checkbox } from '@mantine/core';
import { ErrorNotice } from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import { orderLabels } from '../labels';

export function WriteReview({
  error,
  uncertain,
  confirmMissingDocument,
}: {
  error: Error | null;
  uncertain: boolean;
  confirmMissingDocument?: boolean;
}) {
  return (
    <>
      <ErrorNotice error={error} />
      {uncertain && <Alert color="yellow">{orderLabels.reviewWrite}</Alert>}
      {uncertain && confirmMissingDocument && (
        <Checkbox
          label={labels.verifyDocumentBeforeRetry}
          required
        />
      )}
    </>
  );
}
