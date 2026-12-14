import type { StudyPlanRecord } from '@az/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from './api';

export const studyPlansKey = ['study-plans'] as const;

export function useStudyPlans() {
  return useQuery({
    queryKey: studyPlansKey,
    queryFn: () => api<{ items: StudyPlanRecord[] }>('/study/plans'),
    // Enquanto algum plano está sendo gerado em segundo plano, consulta a cada 4 s.
    refetchInterval: (q) =>
      q.state.data?.items.some((p) => p.status === 'pending') ? 4000 : false,
  });
}
