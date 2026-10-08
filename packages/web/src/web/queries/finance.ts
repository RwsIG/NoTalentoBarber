import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "../lib/api";

export function useFinanceSummary(input: {
  from: string;
  to: string;
  staffId: number | null;
  enabled?: boolean;
}) {
  return useQuery(
    orpc.finance.summary.queryOptions({
      input: { from: input.from, to: input.to, staffId: input.staffId },
      enabled: input.enabled !== false,
      retry: false,
      staleTime: 20_000,
    }),
  );
}

export function useFinanceFirstDate(enabled: boolean) {
  return useQuery(orpc.finance.firstDate.queryOptions({ enabled, retry: false, staleTime: 300_000 }));
}

function useFinanceInvalidator() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: orpc.finance.key() });
}

export function useAddExpense() {
  const invalidate = useFinanceInvalidator();
  return useMutation(orpc.finance.addExpense.mutationOptions({ onSuccess: invalidate }));
}

export function useUpdateExpense() {
  const invalidate = useFinanceInvalidator();
  return useMutation(orpc.finance.updateExpense.mutationOptions({ onSuccess: invalidate }));
}

export function useRemoveExpense() {
  const invalidate = useFinanceInvalidator();
  return useMutation(orpc.finance.removeExpense.mutationOptions({ onSuccess: invalidate }));
}
