# Supported Conflict Types — Phase 2

All conflicts use a deterministic `conflict_key` unique per roster (`UNIQUE (roster_id, conflict_key)`), preventing duplicate records across repeated validation runs.

| Conflict Type | Severity | Description |
| --- | --- | --- |
| `ZERO_COVERAGE` | Critical | Operating brand-process has 0 valid allocated employees (non-leave/non-WO root cause). |
| `INSUFFICIENT_STAFFING` | Critical | Operating brand-process has fewer valid allocated employees than `required_staff`. |
| `LEAVE_COVERAGE_CONFLICT` | Critical | Zero coverage caused specifically by approved leave or comp-off. |
| `WEEKLY_OFF_COVERAGE_CONFLICT` | Critical | Zero coverage caused specifically by scheduled weekly off. |
| `EMPLOYEE_UNAVAILABLE` | Critical | Employee scheduled `WORKING` or holding allocations during mandatory unavailability, leave, or non-working status. |
| `CAPACITY_EXCEEDED` | Critical | Simultaneous daily allocations exceed 100% working capacity. |
| `INCOMPATIBLE_SHIFT` | Critical | Invalid time format or unsupported overnight shift (`end <= start`). |
| `INVALID_ASSIGNMENT` | Critical | Employee allocated to a brand-process without an active effective assignment. |
| `WEEKLY_OFF_RULE_VIOLATION` | Critical | Employee did not receive mandatory `weekly_offs_per_week` in an observable Mon–Sun week. |
| `OPERATING_RULE_VIOLATION` | Critical | Employee allocated to a brand-process on a closed operating day or closed holiday. |
| `PREFERENCE_VIOLATION` | Warning | Preferred weekly-off day moved or soft unavailability overridden to protect coverage. |
| `MULTI_BRAND_IMPACT` | Warning | Grouped explanation indicating a single employee's absence impacted 2+ distinct brands on the same date. |

Conflicts can only transition from `open` to `resolved` when fresh validation confirms the violation no longer exists.
