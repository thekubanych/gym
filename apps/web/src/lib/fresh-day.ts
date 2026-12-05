import { type UseQueryResult } from '@tanstack/react-query';

/**
 * Days may be edited only from a copy loaded after the screen opened:
 * a copy kept on the device can be older than the server and would overwrite it.
 * Without network (the query is paused or failed) the device copy is used.
 */
export function freshData<T>(query: UseQueryResult<T>): T | undefined {
  if (query.data === undefined) return undefined;
  if (query.isFetchedAfterMount || query.fetchStatus === 'paused' || query.isError) {
    return query.data;
  }
  return undefined;
}
