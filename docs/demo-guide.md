# 5-Minute Assessment Demo Guide

Use the seeded **January 2027** roster (`32` employees, `25` brands, `4` pods, `4` processes) to walk through every core capability:

1. **Sign In (`~20s`):** Open `/login` and sign in with the demo operations manager credentials (provided privately in the submission email).
2. **Operations Overview (`/dashboard`, `~30s`):**
   - Point out live counts: **32** active employees, **25** brands (**20 single-resource = 80%**, **5 multi-resource**), **4** pods.
   - Review **Employee Availability by Pod**, the **Brand Staffing** donut, and **Coverage Alerts**.
3. **Master Data & Operating Rules (`~45s`):**
   - Open `/brands` → click **UrbanWear** (`BRD001`, single-resource: CS `365_days`, ACC/NDR `sundays_and_holidays_off`).
   - Open `/brands` → click **NovaBeauty** (`BRD025`, 3-resource with weekday override Monday/Friday `min=3` and Jan 26 date override).
   - Open `/employees` → click **Aarav Mehta** (`EMP001`) to show weekly-off preference vs. mandatory unavailability.
4. **Monthly Roster & Five Views (`/roster`, `~90s`):**
   - Select **January 2027** (generate if not present — completes in `< 0.5s`, creating `992` entries).
   - Switch across all 5 tabs: **Company**, **Pod**, **Brand** (`allocated/required` matrix), **Process**, and **Employee** (mobile-friendly card calendar + status totals).
   - Notice conflict dots on affected cells, subtle Sunday/holiday shading, and **Export CSV** (`smart-roster-2027-01.csv`).
5. **Conflicts & Backup Recommendations (`/conflicts`, `~60s`):**
   - Filter by **Critical** and inspect **UrbanWear CS** on **Jan 18–20** (`EMP001` Aarav Mehta on approved leave → no eligible backup, clear explanation) vs. **CloudWear CS** (`min=2`) / **NovaBeauty CS**.
   - Show why **Publish** is disabled while critical conflicts remain open.
6. **Manual Edit & Impact Preview (`~45s`):**
   - Click any working cell in `/roster` → change status → click **Preview Impact** to see before/after coverage % and newly introduced/resolved conflicts before saving.
7. **Post-Generation Change Handling (`~30s`):**
   - Open `/leaves-holidays` → approve a pending leave (e.g., **Rohan Kulkarni** `EMP003` Jan 25–27) → return to `/roster` or `/conflicts` to see automatic revalidation update the affected entries and surface new shortages without wiping unrelated manual edits.
8. **Reports & CSV Exports (`/reports`, `~30s`):**
   - Inspect **Employee Monthly Summary** (totals strictly equal 31 days), **Brand & Process Coverage**, and **Conflict Summary**.
   - Download **Coverage CSV** and **Conflicts CSV**.
