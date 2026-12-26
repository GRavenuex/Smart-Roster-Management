# Scheduling Flow — Phase 2

```mermaid
flowchart TD
    A["Select Month & Year"] --> B["Load Master Data (Single Batch)"]
    B --> C["Build Operational Calendar & Availability Matrix"]
    C --> D["Apply Mandatory Leaves, Comp-Offs & Unavailability"]
    D --> E["Plan Weekly Offs (Mon–Sun, Prefer Preferred Day)"]
    E --> F["Allocate Process Coverage (Bottleneck First, Primary → Backup)"]
    F --> G["Bounded Repair Passes (Max 3)"]
    G --> H["Assign Final Daily Statuses (W, WO, L, CO, PH, UA)"]
    H --> I["Validate Roster & Detect Conflicts"]
    I --> J["Save Atomically as Draft (save_roster_snapshot RPC)"]
    J --> K{"Critical Conflicts == 0?"}
    K -- "No" --> L["Review Conflicts / Edit Cells / Assign Backups"]
    L --> I
    K -- "Yes" --> M["Publish Roster (Read-Only)"]
    M --> N["Need Later Changes? → Create Draft Revision"]
```

## Post-Generation Change Handling

When leaves, availability, assignments, working rules, holidays, or employee statuses change:

1. `revalidateAffectedRosters()` locates existing `draft` and `published` rosters overlapping the affected dates.
2. **Draft rosters:** Updates entries affected by newly approved mandatory leave/comp-off/unavailability (removing incompatible working allocations while preserving unrelated manual edits) and reconciles conflicts.
3. **Published rosters:** Leaves historical published entries untouched; reconciles conflicts only so the roster automatically displays **Needs attention**, prompting the manager to click **Create Revision**.
