import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "../lib/api";

export function useActiveServices() {
  return useQuery(orpc.services.active.queryOptions({ staleTime: 30_000 }));
}

export function useAllServices() {
  return useQuery(orpc.services.list.queryOptions());
}

function useServicesInvalidator() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: orpc.services.key() });
    queryClient.invalidateQueries({ queryKey: orpc.appointments.key() });
  };
}

export function useCreateService() {
  const invalidate = useServicesInvalidator();
  return useMutation(orpc.services.create.mutationOptions({ onSuccess: invalidate }));
}

export function useUpdateService() {
  const invalidate = useServicesInvalidator();
  return useMutation(orpc.services.update.mutationOptions({ onSuccess: invalidate }));
}

export function useRemoveService() {
  const invalidate = useServicesInvalidator();
  return useMutation(orpc.services.remove.mutationOptions({ onSuccess: invalidate }));
}
