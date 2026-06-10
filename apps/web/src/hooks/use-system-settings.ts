import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/use-auth';
import { apiFetch } from '@/lib/api';

export interface SystemSettingView {
  key: string;
  label: string;
  description: string;
  value: number;
  defaultValue: number;
  min: number;
  max: number;
}

export function useSystemSettings(enabled = true) {
  const { token } = useAuth();
  return useQuery<SystemSettingView[]>({
    queryKey: ['system-settings'],
    queryFn: async () => {
      const res = await apiFetch('/api/settings', token!);
      if (!res.ok) throw new Error('Failed to load settings');
      return res.json();
    },
    enabled: !!token && enabled,
  });
}

export function useUpdateSetting() {
  const { token } = useAuth();
  const qc = useQueryClient();
  return useMutation<void, Error, { key: string; value: number }>({
    mutationFn: async ({ key, value }) => {
      const res = await apiFetch(`/api/settings/${key}`, token!, {
        method: 'PATCH',
        body: JSON.stringify({ value }),
      });
      if (!res.ok) throw new Error('Failed to update setting');
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['system-settings'] }),
  });
}
