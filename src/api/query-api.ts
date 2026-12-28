/**
 * The contract's query hooks. A component that uses one renders again only when something it reads of the query changed.
 *
 * React Query gives a component its query's result as a proxy that notes which fields are read, and renders it again for
 * those alone. The RPC library's own hooks copy the result to add the endpoint to it, which reads every field: each
 * component then rendered at the start and at the end of every refetch as well (`isFetching`, `dataUpdatedAt`), also when
 * what it shows was the same. These return React Query's result as it is, without the endpoint (`contractEndpoint`),
 * which nothing in the app reads.
 *
 * So what a component needs of a query it reads while it renders. A field read only in a handler is as it was at the last
 * render, and no change of it causes another one.
 */
import type { Client } from "@richie-rpc/client";
import type { Contract } from "@richie-rpc/core";
import { createTanstackQueryApi, type TanstackQueryApi } from "@richie-rpc/react-query";
import { useInfiniteQuery, useQuery, useSuspenseInfiniteQuery, useSuspenseQuery, type UseInfiniteQueryOptions, type UseQueryOptions, type UseSuspenseInfiniteQueryOptions, type UseSuspenseQueryOptions } from "@tanstack/react-query";

type Hook<Options, Data = unknown> = Options & { queryData: Data };
type Paged = (context: { pageParam: unknown }) => unknown;

export function createQueryApi<T extends Contract>(client: Client<T>, contract: T): TanstackQueryApi<T> {
  const api = createTanstackQueryApi(client, contract);
  for (const [name, endpoint] of Object.entries(contract)) {
    if (endpoint.type !== "standard" || (endpoint.method !== "GET" && endpoint.method !== "HEAD")) continue;
    const ask = client[name as keyof T] as (request: unknown) => Promise<unknown>;
    Object.assign(api[name as keyof T] as object, {
      useQuery: ({ queryData, ...options }: Hook<UseQueryOptions>) => useQuery({ queryFn: () => ask(queryData), ...options }),
      useSuspenseQuery: ({ queryData, ...options }: Hook<UseSuspenseQueryOptions>) => useSuspenseQuery({ queryFn: () => ask(queryData), ...options }),
      useInfiniteQuery: ({ queryData, ...options }: Hook<UseInfiniteQueryOptions, Paged>) => useInfiniteQuery({ queryFn: ({ pageParam }) => ask(queryData({ pageParam })), ...options }),
      useSuspenseInfiniteQuery: ({ queryData, ...options }: Hook<UseSuspenseInfiniteQueryOptions, Paged>) => useSuspenseInfiniteQuery({ queryFn: ({ pageParam }) => ask(queryData({ pageParam })), ...options }),
    });
  }
  return api;
}
