import { AlertTriangle, CalendarClock, CheckCircle2 } from 'lucide-react';
import { PageHeader } from '@/components/common';
import { Badge, Card } from '@/components/ui/card-badge';

function Phase2Placeholder({
  title,
  description,
  icon: Icon,
  highlights,
  tablesReady,
}: {
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  highlights: string[];
  tablesReady: string[];
}) {
  return (
    <div>
      <PageHeader
        title={title}
        description={description}
        actions={<Badge variant="primary">Upcoming — Phase 2</Badge>}
      />

      <Card className="p-6 sm:p-8">
        <div className="flex flex-col items-start gap-4 sm:flex-row">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary-light text-primary">
            <Icon className="h-5 w-5" />
          </div>
          <div className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-foreground">
                Scheduled for Phase 2 implementation
              </h2>
              <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                Phase 1 establishes the master data, working rules, resource
                assignments, availability constraints, leaves, and holidays required
                by the scheduling engine. No placeholder schedules or synthetic
                conflict records are displayed here.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-md border border-border bg-slate-50/70 p-4">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Planned capabilities
                </h3>
                <ul className="space-y-1.5 text-sm text-foreground">
                  {highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-md border border-border bg-slate-50/70 p-4">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Database tables prepared
                </h3>
                <ul className="space-y-1.5 text-sm text-foreground">
                  {tablesReady.map((tbl) => (
                    <li key={tbl} className="font-mono text-xs text-slate-700">
                      public.{tbl}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}

export function MonthlyRosterPlaceholderPage() {
  return (
    <Phase2Placeholder
      title="Monthly Roster"
      description="Automated monthly roster generation and daily brand-process allocation matrix."
      icon={CalendarClock}
      highlights={[
        'Generate monthly rosters from active assignments and working rules',
        'Respect approved leaves, comp-offs, and mandatory unavailability',
        'Honor preferred weekly-off days and weekly-off entitlements',
        'Support daily brand-process allocations separately from attendance status',
      ]}
      tablesReady={['rosters', 'roster_entries', 'roster_allocations']}
    />
  );
}

export function ConflictsPlaceholderPage() {
  return (
    <Phase2Placeholder
      title="Conflicts"
      description="Automated conflict detection for staffing gaps, leaves, shifts, and rule mismatches."
      icon={AlertTriangle}
      highlights={[
        'Flag understaffed brand-processes including weekday/date overrides',
        'Surface coverage shortages caused by approved leaves and comp-offs',
        'Detect incompatible shift timings and over-allocated employees',
        'Track conflict severity, acknowledgement, and resolution status',
      ]}
      tablesReady={['conflicts', 'roster_entries', 'roster_allocations']}
    />
  );
}
