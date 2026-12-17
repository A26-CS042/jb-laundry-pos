import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestContextStore {
  requestId: string;
}

const requestContextStorage = new AsyncLocalStorage<RequestContextStore>();

export const runWithRequestContext = <T>(store: RequestContextStore, fn: () => T): T =>
  requestContextStorage.run(store, fn);

export const getRequestId = (): string | undefined => requestContextStorage.getStore()?.requestId;
