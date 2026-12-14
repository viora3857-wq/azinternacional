import type { StudyPlanRecord } from '@az/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from './api';

export const studyPlansKey = ['study-plans'] as const;

export function useStudyPlans() {
  return useQuery({
    queryKey: studyPlansKey,
    queryFn: () => api<{ items: StudyPlanRecord[] }>('/study/plans'),
  });
}
