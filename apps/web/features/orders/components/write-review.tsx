import { Alert } from '@mantine/core';
import { ErrorNotice } from '@/features/seller/components/states';
import { orderLabels } from '../labels';

export function WriteReview({
  error,
  uncertain,
}: {
  error: Error | null;
  uncertain: boolean;
}) {
  return (
    <>
      <ErrorNotice error={error} />
      {uncertain && <Alert color="yellow">{orderLabels.reviewWrite}</Alert>}
    </>
  );
}
