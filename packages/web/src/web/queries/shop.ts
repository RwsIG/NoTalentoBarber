import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "../lib/api";

export function useShopInfo() {
  return useQuery(orpc.shop.info.queryOptions({ staleTime: 60_000 }));
}

export function useShopNow() {
  return useQuery(orpc.shop.now.queryOptions({ refetchInterval: 60_000 }));
}

export function useShopSettings() {
  return useQuery(orpc.shop.settings.queryOptions({ retry: false }));
}

export function useUpdateSettings() {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.shop.updateSettings.mutationOptions({
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: orpc.shop.key() });
      },
    }),
  );
}

export function useUpdateShopHours() {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.shop.updateShopHours.mutationOptions({
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: orpc.shop.key() });
        queryClient.invalidateQueries({ queryKey: orpc.appointments.key() });
      },
    }),
  );
}

export function useStaffHours(staffId: number | null) {
  return useQuery(
    orpc.shop.staffHours.queryOptions({
      input: { staffId: staffId ?? 0 },
      enabled: staffId !== null,
    }),
  );
}

export function useUpdateStaffHours() {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.shop.updateStaffHours.mutationOptions({
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: orpc.shop.key() });
        queryClient.invalidateQueries({ queryKey: orpc.appointments.key() });
      },
    }),
  );
}
