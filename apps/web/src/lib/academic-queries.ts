import type { ReportCardAnalysis, ReportCardRecord } from '@az/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from './api';

export type SavedCard = ReportCardRecord & { analysis: ReportCardAnalysis };

export const reportCardsKey = ['report-cards'] as const;
export const achievementsKey = ['achievements'] as const;
export const credentialsKey = ['credentials'] as const;
export const savedUniversitiesKey = ['universities-saved'] as const;

export function useReportCards() {
  return useQuery({
    queryKey: reportCardsKey,
    queryFn: () => api<{ items: SavedCard[] }>('/report-cards'),
  });
}
