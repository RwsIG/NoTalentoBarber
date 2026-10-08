import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "../lib/api";

/** Horários livres para o cliente. Refaz a cada 30s para refletir cancelamentos na hora. */
export function useAvailability(input: {
  staffId: number | null;
  date: string | null;
  serviceIds: number[];
}) {
  const enabled = Boolean(input.staffId && input.date && input.serviceIds.length > 0);
  return useQuery(
    orpc.appointments.availability.queryOptions({
      input: {
        staffId: input.staffId ?? 0,
        date: input.date ?? "1970-01-01",
        serviceIds: input.serviceIds,
      },
      enabled,
      refetchInterval: enabled ? 30_000 : false,
      staleTime: 0,
    }),
  );
}

/** Horários livres para o barbeiro encaixar (sem antecedência mínima). */
export function useStaffAvailability(input: {
  staffId: number | null;
  date: string | null;
  serviceIds: number[];
  enabled?: boolean;
}) {
  const enabled =
    Boolean(input.staffId && input.date && input.serviceIds.length > 0) && input.enabled !== false;
  return useQuery(
    orpc.appointments.availabilityForStaff.queryOptions({
      input: {
        staffId: input.staffId ?? 0,
        date: input.date ?? "1970-01-01",
        serviceIds: input.serviceIds,
      },
      enabled,
      staleTime: 0,
    }),
  );
}

export function useOpenDays(input: { staffId: number | null; serviceIds: number[]; days?: number }) {
  const enabled = Boolean(input.staffId && input.serviceIds.length > 0);
  return useQuery(
    orpc.appointments.openDays.queryOptions({
      input: {
        staffId: input.staffId ?? 0,
        serviceIds: input.serviceIds,
        days: input.days ?? 21,
      },
      enabled,
      // o calendário se atualiza sozinho: aba aberta por horas (ou virada do dia) não mostra
      // mais contagem antiga de vagas
      refetchInterval: enabled ? 60_000 : false,
      staleTime: 20_000,
    }),
  );
}

export function useCreateAppointment() {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.appointments.create.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries({ queryKey: orpc.appointments.key() }),
    }),
  );
}

export function useCreateByStaff() {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.appointments.createByStaff.mutationOptions({
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: orpc.appointments.key() });
        queryClient.invalidateQueries({ queryKey: orpc.finance.key() });
      },
    }),
  );
}

export function useLookupAppointment() {
  return useMutation(orpc.appointments.lookup.mutationOptions());
}

export function useCancelByClient() {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.appointments.cancelByClient.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries({ queryKey: orpc.appointments.key() }),
    }),
  );
}

export function useCancelByStaff() {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.appointments.cancelByStaff.mutationOptions({
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: orpc.appointments.key() });
        queryClient.invalidateQueries({ queryKey: orpc.finance.key() });
      },
    }),
  );
}

export function useSetAppointmentStatus() {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.appointments.setStatus.mutationOptions({
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: orpc.appointments.key() });
        queryClient.invalidateQueries({ queryKey: orpc.finance.key() });
      },
    }),
  );
}

/** Conclui o atendimento, com os serviços adicionais feitos na cadeira. */
export function useCompleteAppointment() {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.appointments.complete.mutationOptions({
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: orpc.appointments.key() });
        queryClient.invalidateQueries({ queryKey: orpc.finance.key() });
      },
    }),
  );
}

/** Agenda de um dia. Atualiza sozinha para o barbeiro ver cancelamentos na hora. */
export function useDayAgenda(input: { date: string; staffId: number | null; enabled?: boolean }) {
  return useQuery(
    orpc.appointments.day.queryOptions({
      input: { date: input.date, staffId: input.staffId },
      enabled: input.enabled !== false,
      refetchInterval: 30_000,
      retry: false,
      staleTime: 0,
    }),
  );
}

export function useCalendarAgenda(input: { from: string; to: string; staffId: number | null }) {
  return useQuery(orpc.appointments.calendar.queryOptions({
    input, refetchInterval: 30_000, staleTime: 15_000, retry: false,
  }));
}

export function useUpcoming(input: {
  from: string;
  to: string;
  staffId: number | null;
  enabled?: boolean;
}) {
  return useQuery(
    orpc.appointments.upcoming.queryOptions({
      input: { from: input.from, to: input.to, staffId: input.staffId },
      enabled: input.enabled !== false,
      retry: false,
    }),
  );
}
