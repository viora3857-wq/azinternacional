import type { SubjectStat } from '@az/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';

export interface SubjectsData {
  items: SubjectStat[];
  hidden: number;
}
export function useSubjects(schoolId: string, className: string, enabled: boolean) {
  const params = new URLSearchParams();
  if (schoolId) params.set('schoolId', schoolId);
  if (className) params.set('className', className);
  return useQuery({
    queryKey: ['admin', 'subjects', schoolId, className],
    enabled,
    queryFn: () => api<SubjectsData>(`/admin/subjects?${params.toString()}`),
  });
}
