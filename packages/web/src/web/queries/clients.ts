import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "../lib/api";

/** Lista de clientes do painel, com busca por nome, sobrenome ou telefone. */
export function useClients(input: { query: string; staffId?: number | null; enabled?: boolean }) {
  return useQuery(
    orpc.clients.list.queryOptions({
      input: {
        query: input.query,
        staffId: input.staffId ?? null,
        limit: 200,
      },
      enabled: input.enabled !== false,
      staleTime: 10_000,
    }),
  );
}

/** Histórico completo de um cliente. */
export function useClientDetail(phone: string | null) {
  return useQuery(
    orpc.clients.detail.queryOptions({
      input: { phone: phone ?? "" },
      enabled: Boolean(phone),
      staleTime: 10_000,
    }),
  );
}

/** LGPD: apaga os dados pessoais de um cliente (só o proprietário). */
export function useAnonymizeClient() {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.clients.anonymize.mutationOptions({
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: orpc.clients.key() });
        queryClient.invalidateQueries({ queryKey: orpc.appointments.key() });
        queryClient.invalidateQueries({ queryKey: orpc.finance.key() });
      },
    }),
  );
}
