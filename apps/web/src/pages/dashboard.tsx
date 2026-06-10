import { useQuery } from '@tanstack/react-query';
import { Activity, Inbox, Bot, User, CheckCircle } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, ResponsiveContainer, Tooltip, Legend } from 'recharts';
import { useAuth } from '@/hooks/use-auth';
import { apiFetch } from '@/lib/api';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

interface Metrics {
  active: number;
  queued: number;
  aiHandled: number;
  humanHandled: number;
  closedToday: number;
}

interface TimelinePoint {
  date: string;
  created: number;
  aiResolved: number;
  handedOff: number;
}

/** 2026-06-09 → 09/06 (exibição) */
function shortDate(iso: string): string {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

export function DashboardPage() {
  const { token } = useAuth();

  const { data: metrics, isLoading } = useQuery<Metrics>({
    queryKey: ['metrics'],
    queryFn: async () => {
      const res = await apiFetch('/api/metrics', token!);
      if (!res.ok) throw new Error('Failed to fetch metrics');
      return res.json();
    },
    refetchInterval: 30_000,
    enabled: !!token,
  });

  const { data: timeline } = useQuery<TimelinePoint[]>({
    queryKey: ['metrics-timeline'],
    queryFn: async () => {
      const res = await apiFetch('/api/metrics/timeline', token!);
      if (!res.ok) throw new Error('Failed to fetch timeline');
      return res.json();
    },
    refetchInterval: 60_000,
    enabled: !!token,
  });

  const chartData = (timeline ?? []).map((p) => ({
    ...p,
    day: shortDate(p.date),
  }));

  const cards = [
    { label: 'Ativas', value: metrics?.active, icon: Activity, color: 'text-blue-400' },
    { label: 'Na fila', value: metrics?.queued, icon: Inbox, color: 'text-warning' },
    { label: 'IA', value: metrics?.aiHandled, icon: Bot, color: 'text-success' },
    { label: 'Humano', value: metrics?.humanHandled, icon: User, color: 'text-purple-400' },
    { label: 'Encerradas hoje', value: metrics?.closedToday, icon: CheckCircle, color: 'text-zinc-400' },
  ];

  return (
    <div className="p-6 space-y-6">
      <h1 className="text-xl font-bold text-foreground">Dashboard</h1>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {cards.map(({ label, value, icon: Icon, color }) => (
          <Card key={label} size="sm">
            <CardContent>
              {isLoading ? (
                <div className="space-y-2" data-testid="metric-skeleton">
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-8 w-12" />
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">{label}</span>
                    <Icon size={18} className={color} />
                  </div>
                  <p className="mt-1 text-2xl font-bold text-foreground">
                    {value ?? 0}
                  </p>
                </>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Chart */}
      <Card>
        <CardHeader>
          <h2 className="text-sm font-medium text-muted-foreground">
            Últimos 14 dias
          </h2>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={280}>
            <AreaChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="day" stroke="var(--muted-foreground)" fontSize={12} />
              <YAxis stroke="var(--muted-foreground)" fontSize={12} allowDecimals={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'var(--card)',
                  border: '1px solid var(--border)',
                  borderRadius: 8,
                  color: 'var(--foreground)',
                }}
              />
              <Legend />
              <Area
                type="monotone"
                dataKey="created"
                name="Conversas"
                stroke="var(--primary)"
                fill="var(--primary)"
                fillOpacity={0.15}
              />
              <Area
                type="monotone"
                dataKey="aiResolved"
                name="IA resolveu"
                stroke="#22c55e"
                fill="#22c55e"
                fillOpacity={0.12}
              />
              <Area
                type="monotone"
                dataKey="handedOff"
                name="Foi pra humano"
                stroke="#a855f7"
                fill="#a855f7"
                fillOpacity={0.12}
              />
            </AreaChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
    </div>
  );
}
