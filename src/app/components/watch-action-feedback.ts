import { CollectionConflictError } from '../services/collection-store.service';

export function watchActionFailure(error: unknown, failureMessage: string) {
  return error instanceof CollectionConflictError
    ? error.message
    : `${failureMessage} Please try again.`;
}
