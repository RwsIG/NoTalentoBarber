import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "../lib/api";

export function useBarbers() {
  return useQuery(orpc.staff.barbers.queryOptions({ staleTime: 30_000 }));
}

export function useNeedsSetup() {
  return useQuery(orpc.staff.needsSetup.queryOptions({ staleTime: 10_000 }));
}

export function useMe(enabled: boolean, userId?: string) {
  const options = orpc.staff.me.queryOptions({ enabled, retry: false });
  return useQuery({ ...options, queryKey: [...options.queryKey, userId ?? "anonymous"] });
}

export function useChangeOwnPassword() {
  return useMutation(orpc.staff.changeOwnPassword.mutationOptions({ gcTime: 0, retry: false }));
}

export function useStaffList() {
  return useQuery(orpc.staff.list.queryOptions({ retry: false, staleTime: 30_000 }));
}

function useStaffInvalidator() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: orpc.staff.key() });
    queryClient.invalidateQueries({ queryKey: orpc.appointments.key() });
  };
}

export function useSetupOwner() {
  const queryClient = useQueryClient();
  const invalidate = useStaffInvalidator();
  return useMutation(
    orpc.staff.setupOwner.mutationOptions({
      onSuccess: () => {
        invalidate();
        // nome da barbearia, telefone e serviços padrão acabaram de ser gravados
        queryClient.invalidateQueries({ queryKey: orpc.shop.key() });
        queryClient.invalidateQueries({ queryKey: orpc.services.key() });
      },
    }),
  );
}

export function useCreateStaff() {
  const invalidate = useStaffInvalidator();
  return useMutation(orpc.staff.create.mutationOptions({ onSuccess: invalidate }));
}

export function useUpdateStaff() {
  const invalidate = useStaffInvalidator();
  return useMutation(orpc.staff.update.mutationOptions({ onSuccess: invalidate }));
}

export function useRemoveStaff() {
  const invalidate = useStaffInvalidator();
  return useMutation(orpc.staff.remove.mutationOptions({ onSuccess: invalidate }));
}
