import type { ExamRecord } from '@az/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from './api';

export const examsKey = ['exams'] as const;

export function useExams() {
  return useQuery({
    queryKey: examsKey,
    queryFn: () => api<{ items: ExamRecord[] }>('/exams'),
    // Enquanto a IA gera ou corrige em segundo plano, consulta a cada 4 s.
    refetchInterval: (q) =>
      q.state.data?.items.some((e) => e.status === 'pending' || e.status === 'grading')
        ? 4000
        : false,
  });
}
