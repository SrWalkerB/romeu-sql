import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getProxyPassword } from "../connections/secretsRepository";
import type { Connection } from "../connections/types";
import { listProxies, renewProxyPassword, startProxy, stopProxy, type ProxyStatus } from "./service";

const proxiesQueryKey = ["proxies"] as const;
const proxyPasswordQueryKey = (connectionId: string) => ["proxyPassword", connectionId] as const;
const NO_PROXIES: ProxyStatus[] = [];

export function useProxies() {
  const { data = NO_PROXIES } = useQuery({
    queryKey: proxiesQueryKey,
    queryFn: listProxies,
    refetchInterval: (query) => (query.state.data?.length ? 3000 : false),
  });
  return data;
}

/** The password is only read while `showPassword` is true, and is not kept after that. */
export function useProxyControls(connection: Connection, showPassword: boolean) {
  const queryClient = useQueryClient();
  const password = useQuery({
    queryKey: proxyPasswordQueryKey(connection.id),
    queryFn: async () => (await getProxyPassword(connection.id)) ?? null,
    enabled: showPassword,
    staleTime: 0,
    gcTime: 0,
  });
  const onSuccess = (proxies: ProxyStatus[]) => {
    // A poll that started before this change would bring the old list back.
    void queryClient.cancelQueries({ queryKey: proxiesQueryKey });
    queryClient.setQueryData(proxiesQueryKey, proxies);
  };
  // Even a failed restart may have changed the list and the password.
  const onSettled = () => {
    void queryClient.invalidateQueries({ queryKey: proxiesQueryKey });
    void queryClient.invalidateQueries({ queryKey: proxyPasswordQueryKey(connection.id) });
  };
  const start = useMutation({ mutationFn: (port: number) => startProxy(connection, port), onSuccess, onSettled });
  const stop = useMutation({ mutationFn: () => stopProxy(connection.id), onSuccess, onSettled });
  const renew = useMutation({ mutationFn: (proxy: ProxyStatus) => renewProxyPassword(connection, proxy), onSuccess, onSettled });

  return { password, start, stop, renew };
}
