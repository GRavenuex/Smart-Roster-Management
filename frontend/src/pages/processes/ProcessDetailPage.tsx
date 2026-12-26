import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { getProcess } from '@/services/processService';
import type { ProcessDetail } from '@/types';
import {
  ActiveBadge,
  ErrorState,
  LoadingState,
  PageHeader,
} from '@/components/common';
import { Badge, Card } from '@/components/ui/card-badge';
import { OPERATING_PATTERN_LABELS } from '@/utils/constants';

export function ProcessDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [process, setProcess] = useState<ProcessDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      setProcess(await getProcess(id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load process.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState label="Loading process details..." />;
  if (error || !process) {
    return <ErrorState message={error || 'Process not found.'} onRetry={load} />;
  }

  return (
    <div className="space-y-5">
      <div className="mb-1">
        <Link
          to="/processes"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Processes
        </Link>
      </div>

      <PageHeader
        title={process.name}
        description={`${process.process_code}${
          process.description ? ` — ${process.description}` : ''
        }`}
        actions={<ActiveBadge active={process.is_active} />}
      />

      <Card className="overflow-hidden">
        <div className="border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">
            Associated Brands ({process.associated_brands.length})
          </h2>
        </div>
        {process.associated_brands.length === 0 ? (
          <div className="p-6 text-center text-xs text-muted-foreground">
            No brands are currently using this process.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-slate-50 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-5 py-2.5">Brand</th>
                  <th className="px-5 py-2.5">Industry</th>
                  <th className="px-5 py-2.5">Operating Pattern</th>
                  <th className="px-5 py-2.5">Min Staff</th>
                  <th className="px-5 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {process.associated_brands.map((bp) => (
                  <tr key={bp.id} className="hover:bg-slate-50">
                    <td className="px-5 py-2.5 font-medium text-foreground">
                      {bp.brand ? (
                        <Link
                          to={`/brands/${bp.brand.id}`}
                          className="hover:text-primary"
                        >
                          {bp.brand.name}
                        </Link>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-5 py-2.5 text-muted-foreground">
                      {bp.brand?.industry || '—'}
                    </td>
                    <td className="px-5 py-2.5 text-muted-foreground">
                      {bp.working_rule ? (
                        OPERATING_PATTERN_LABELS[bp.working_rule.operating_pattern]
                      ) : (
                        <Badge variant="warning">Rule not set</Badge>
                      )}
                    </td>
                    <td className="px-5 py-2.5 font-medium text-foreground">
                      {bp.working_rule?.minimum_staff ?? '—'}
                    </td>
                    <td className="px-5 py-2.5">
                      <ActiveBadge active={bp.is_active} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
