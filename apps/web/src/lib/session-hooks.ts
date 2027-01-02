import type { Locale } from '@az/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { api } from './api';
import { meKey } from './queries';

export function useSignOut() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: () => api<void>('/auth/logout', { method: 'POST', body: {} }),
    onSettled: () => {
      qc.clear();
      navigate('/login', { replace: true });
    },
  });
}

export function usePersistLocale() {
  const qc = useQueryClient();
  return (locale: Locale) => {
    void api<void>('/account/profile', { method: 'PATCH', body: { locale } })
      .then(() => qc.invalidateQueries({ queryKey: meKey }))
      .catch(() => undefined); // o idioma já mudou na tela; falha só não sincroniza com a conta
  };
}

export const DEMO_VIEWS = ['admin', 'teacher', 'student'] as const;
export type DemoView = (typeof DEMO_VIEWS)[number];
export const DEMO_LABEL = {
  admin: 'demo.asAdmin',
  teacher: 'demo.asTeacher',
  student: 'demo.asStudent',
} as const;

/** Abre a escola de demonstração. Recarrega a página: nada da conta anterior fica em memória. */
export function useOpenDemo() {
  return useMutation({
    mutationFn: (as: DemoView) => api<void>('/demo/open', { body: { as } }),
    onSuccess: (_data, as) => window.location.assign(as === 'student' ? '/dashboard' : '/admin'),
  });
}
