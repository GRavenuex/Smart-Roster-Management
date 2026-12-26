-- =============================================================================
-- Smart Roster Management System — Idempotent Sample Dataset
-- File: supabase/seed.sql
--
-- Demo Month: January 2027 (with active leaves also spanning 2026-12-24)
-- Weekday numbering convention (ISO-8601): 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat, 7=Sun
--
-- Distribution summary:
--   - 4 Operational Pods (Pod Alpha, Pod Beta, Pod Gamma, Pod Delta)
--   - 32 Active Employees (8 per pod; 4 Pod Leads included inside the 32)
--   - 4 Process Types (CS, ACC, NDR, RET)
--   - 25 Active D2C Brands:
--       * 20 Single-Resource Brands (80%) -> EMP001..EMP020 (1 dedicated employee each)
--       *  3 Two-Resource Brands          -> EMP021..EMP026 (2 employees each)
--       *  2 Three-Resource Brands        -> EMP027..EMP032 (3 employees each)
--   - Cross-brand backup assignments exist ONLY among the 5 multi-resource brands
--     so the 20 single-resource brands remain strictly 1 distinct employee each.
--
-- This script is fully repeatable / idempotent (safe to re-run without duplicates).
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Operational Pods (insert first without lead_employee_id to satisfy FK order)
-- -----------------------------------------------------------------------------
INSERT INTO public.pods (pod_code, name, description, is_active) VALUES
  ('POD-ALPHA', 'Pod Alpha', 'Apparel, beauty, and personal care D2C brands.', TRUE),
  ('POD-BETA',  'Pod Beta',  'Home, kitchen, wellness, and lifestyle D2C brands.', TRUE),
  ('POD-GAMMA', 'Pod Gamma', 'Electronics, accessories, and specialty D2C brands.', TRUE),
  ('POD-DELTA', 'Pod Delta', 'Food, fitness, and high-volume multi-resource brands.', TRUE)
ON CONFLICT (pod_code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  is_active = EXCLUDED.is_active;

-- -----------------------------------------------------------------------------
-- 2. Processes (4 default operational processes)
-- -----------------------------------------------------------------------------
INSERT INTO public.processes (process_code, name, description, is_active) VALUES
  ('CS',  'Customer Support',               'Inbound voice, chat, email, and ticket resolution.', TRUE),
  ('ACC', 'Abandoned Cart Conversions',     'Outbound follow-ups to recover incomplete checkouts.', TRUE),
  ('NDR', 'Non-Delivery Report Management', 'Courier exception handling and delivery re-attempts.', TRUE),
  ('RET', 'Customer Retention',             'Repeat-order outreach, feedback loops, and win-back campaigns.', TRUE)
ON CONFLICT (process_code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  is_active = EXCLUDED.is_active;

-- -----------------------------------------------------------------------------
-- 3. Employees (32 fictional employees, 8 per pod, 4 pod leads included)
-- -----------------------------------------------------------------------------
WITH emp_seed (
  employee_code, full_name, email, phone, designation, pod_code,
  joining_date, preferred_weekly_off, weekly_offs_per_week, notes
) AS (
  VALUES
    -- Pod Alpha (EMP001–EMP008)
    ('EMP001', 'Aarav Mehta',       'aarav.mehta@smartroster.demo',       '+91-9800000001', 'Pod Lead',                    'POD-ALPHA', '2024-01-15'::date, 7, 1, 'Leads Pod Alpha. Dedicated manager for UrbanWear.'),
    ('EMP002', 'Priya Nair',        'priya.nair@smartroster.demo',        '+91-9800000002', 'Senior Operations Associate', 'POD-ALPHA', '2024-02-10'::date, 6, 1, 'Experienced across CS and ACC.'),
    ('EMP003', 'Rohan Kulkarni',    'rohan.kulkarni@smartroster.demo',    '+91-9800000003', 'Operations Associate',        'POD-ALPHA', '2024-03-05'::date, 7, 1, 'Handles FitFuel end-to-end.'),
    ('EMP004', 'Ananya Iyer',       'ananya.iyer@smartroster.demo',       '+91-9800000004', 'Operations Associate',        'POD-ALPHA', '2024-04-01'::date, 2, 1, 'Prefers Tuesday weekly off.'),
    ('EMP005', 'Vikram Joshi',      'vikram.joshi@smartroster.demo',      '+91-9800000005', 'Operations Associate',        'POD-ALPHA', '2024-05-12'::date, 3, 1, 'Handles TrendCart operations.'),
    ('EMP006', 'Meera Menon',       'meera.menon@smartroster.demo',       '+91-9800000006', 'Senior Operations Associate', 'POD-ALPHA', '2024-06-18'::date, 7, 2, 'Two weekly offs approved per policy.'),
    ('EMP007', 'Siddharth Rao',     'siddharth.rao@smartroster.demo',     '+91-9800000007', 'Operations Associate',        'POD-ALPHA', '2024-07-01'::date, 4, 1, 'Dedicated StyleHub associate.'),
    ('EMP008', 'Kavya Reddy',       'kavya.reddy@smartroster.demo',       '+91-9800000008', 'Operations Associate',        'POD-ALPHA', '2024-08-20'::date, 1, 1, 'Dedicated FreshBasket associate.'),

    -- Pod Beta (EMP009–EMP016)
    ('EMP009', 'Ishaan Verma',      'ishaan.verma@smartroster.demo',      '+91-9800000009', 'Pod Lead',                    'POD-BETA',  '2024-01-20'::date, 7, 1, 'Leads Pod Beta. Manages LuxeCare.'),
    ('EMP010', 'Neha Kapoor',       'neha.kapoor@smartroster.demo',       '+91-9800000010', 'Senior Operations Associate', 'POD-BETA',  '2024-02-14'::date, 6, 1, 'Dedicated TechNest associate.'),
    ('EMP011', 'Arjun Desai',       'arjun.desai@smartroster.demo',       '+91-9800000011', 'Operations Associate',        'POD-BETA',  '2024-03-11'::date, 7, 1, 'Dedicated CraftAura associate.'),
    ('EMP012', 'Sneha Chatterjee',  'sneha.chatterjee@smartroster.demo',  '+91-9800000012', 'Operations Associate',        'POD-BETA',  '2024-04-22'::date, 5, 1, 'Dedicated BloomBox associate.'),
    ('EMP013', 'Karan Malhotra',    'karan.malhotra@smartroster.demo',    '+91-9800000013', 'Operations Associate',        'POD-BETA',  '2024-05-03'::date, 2, 1, 'Dedicated SwiftBite associate.'),
    ('EMP014', 'Divya Bansal',      'divya.bansal@smartroster.demo',      '+91-9800000014', 'Operations Associate',        'POD-BETA',  '2024-06-09'::date, 7, 1, 'Dedicated ZenPaws associate.'),
    ('EMP015', 'Nikhil Gupta',      'nikhil.gupta@smartroster.demo',      '+91-9800000015', 'Operations Associate',        'POD-BETA',  '2024-07-15'::date, 3, 1, 'Dedicated ThreadLine associate.'),
    ('EMP016', 'Pooja Sharma',      'pooja.sharma@smartroster.demo',      '+91-9800000016', 'Senior Operations Associate', 'POD-BETA',  '2024-08-01'::date, 6, 2, 'Two weekly offs per contract.'),

    -- Pod Gamma (EMP017–EMP024)
    ('EMP017', 'Rahul Sharma',      'rahul.sharma@smartroster.demo',      '+91-9800000017', 'Pod Lead',                    'POD-GAMMA', '2024-01-10'::date, 7, 1, 'Leads Pod Gamma. Handles AeroFit multi-process.'),
    ('EMP018', 'Ritu Agarwal',      'ritu.agarwal@smartroster.demo',      '+91-9800000018', 'Operations Associate',        'POD-GAMMA', '2024-02-28'::date, 4, 1, 'Dedicated SunSpice associate.'),
    ('EMP019', 'Manish Tiwari',     'manish.tiwari@smartroster.demo',     '+91-9800000019', 'Operations Associate',        'POD-GAMMA', '2024-03-19'::date, 7, 1, 'Dedicated TerraBrew associate.'),
    ('EMP020', 'Shreya Bose',       'shreya.bose@smartroster.demo',       '+91-9800000020', 'Operations Associate',        'POD-GAMMA', '2024-04-15'::date, 1, 1, 'Dedicated CrispKicks associate.'),
    ('EMP021', 'Aditya Sengupta',   'aditya.sengupta@smartroster.demo',   '+91-9800000021', 'Senior Operations Associate', 'POD-GAMMA', '2024-05-21'::date, 7, 1, 'CloudWear primary resource.'),
    ('EMP022', 'Tanvi Kulkarni',    'tanvi.kulkarni@smartroster.demo',    '+91-9800000022', 'Operations Associate',        'POD-GAMMA', '2024-06-11'::date, 2, 1, 'CloudWear & PeakGear cross-brand backup.'),
    ('EMP023', 'Harsh Patel',       'harsh.patel@smartroster.demo',       '+91-9800000023', 'Operations Associate',        'POD-GAMMA', '2024-07-08'::date, 6, 1, 'VelvetHome primary CS & ACC.'),
    ('EMP024', 'Nandini Rao',       'nandini.rao@smartroster.demo',       '+91-9800000024', 'Operations Associate',        'POD-GAMMA', '2024-08-14'::date, 3, 1, 'VelvetHome & NovaBeauty backup.'),

    -- Pod Delta (EMP025–EMP032)
    ('EMP025', 'Suresh Krishnan',   'suresh.krishnan@smartroster.demo',   '+91-9800000025', 'Pod Lead',                    'POD-DELTA', '2024-01-08'::date, 7, 1, 'Leads Pod Delta. Oversees high-volume brands.'),
    ('EMP026', 'Bhavna Jain',       'bhavna.jain@smartroster.demo',       '+91-9800000026', 'Senior Operations Associate', 'POD-DELTA', '2024-02-05'::date, 4, 1, 'BrightLeaf primary & NovaBeauty backup.'),
    ('EMP027', 'Devansh Mishra',    'devansh.mishra@smartroster.demo',    '+91-9800000027', 'Senior Operations Associate', 'POD-DELTA', '2024-03-02'::date, 7, 1, 'PeakGear CS anchor.'),
    ('EMP028', 'Ritika Saxena',     'ritika.saxena@smartroster.demo',     '+91-9800000028', 'Operations Associate',        'POD-DELTA', '2024-04-09'::date, 6, 1, 'PeakGear CS & ACC specialist.'),
    ('EMP029', 'Akash Yadav',       'akash.yadav@smartroster.demo',       '+91-9800000029', 'Operations Associate',        'POD-DELTA', '2024-05-16'::date, 2, 1, 'PeakGear Retention & VelvetHome backup.'),
    ('EMP030', 'Simran Kaur',       'simran.kaur@smartroster.demo',       '+91-9800000030', 'Senior Operations Associate', 'POD-DELTA', '2024-06-24'::date, 7, 1, 'NovaBeauty lead CS resource.'),
    ('EMP031', 'Gaurav Bhatia',     'gaurav.bhatia@smartroster.demo',     '+91-9800000031', 'Operations Associate',        'POD-DELTA', '2024-07-19'::date, 3, 1, 'NovaBeauty CS & ACC specialist.'),
    ('EMP032', 'Isha Choudhary',    'isha.choudhary@smartroster.demo',    '+91-9800000032', 'Operations Associate',        'POD-DELTA', '2024-08-27'::date, 5, 1, 'NovaBeauty NDR & BrightLeaf backup.')
)
INSERT INTO public.employees (
  employee_code, full_name, email, phone, designation, pod_id,
  joining_date, preferred_weekly_off, weekly_offs_per_week, is_active, notes
)
SELECT
  s.employee_code, s.full_name, s.email, s.phone, s.designation, p.id,
  s.joining_date, s.preferred_weekly_off, s.weekly_offs_per_week, TRUE, s.notes
FROM emp_seed s
JOIN public.pods p ON p.pod_code = s.pod_code
ON CONFLICT (employee_code) DO UPDATE SET
  full_name = EXCLUDED.full_name,
  email = EXCLUDED.email,
  phone = EXCLUDED.phone,
  designation = EXCLUDED.designation,
  pod_id = EXCLUDED.pod_id,
  joining_date = EXCLUDED.joining_date,
  preferred_weekly_off = EXCLUDED.preferred_weekly_off,
  weekly_offs_per_week = EXCLUDED.weekly_offs_per_week,
  is_active = EXCLUDED.is_active,
  notes = EXCLUDED.notes;

-- Assign the 4 pod leads
UPDATE public.pods p
SET lead_employee_id = e.id
FROM public.employees e
WHERE (p.pod_code = 'POD-ALPHA' AND e.employee_code = 'EMP001')
   OR (p.pod_code = 'POD-BETA'  AND e.employee_code = 'EMP009')
   OR (p.pod_code = 'POD-GAMMA' AND e.employee_code = 'EMP017')
   OR (p.pod_code = 'POD-DELTA' AND e.employee_code = 'EMP025');

-- -----------------------------------------------------------------------------
-- 4. Brands (25 fictional D2C brands)
-- -----------------------------------------------------------------------------
INSERT INTO public.brands (brand_code, name, industry, description, is_active) VALUES
  -- 20 Single-resource brands (80%)
  ('BRD001', 'UrbanWear',    'Fashion & Apparel',       'Contemporary streetwear and casual basics.', TRUE),
  ('BRD002', 'GlowSkin',     'Skincare & Beauty',       'Dermatologist-tested everyday skincare.', TRUE),
  ('BRD003', 'FitFuel',      'Health & Nutrition',      'Plant-based protein and workout nutrition.', TRUE),
  ('BRD004', 'PureLiving',   'Home & Living',           'Minimalist organic home essentials.', TRUE),
  ('BRD005', 'TrendCart',    'Fashion Accessories',     'Fast-moving seasonal accessories and bags.', TRUE),
  ('BRD006', 'EcoNest',      'Sustainable Home',        'Zero-waste kitchen and household products.', TRUE),
  ('BRD007', 'StyleHub',     'Fashion & Apparel',       'Curated ethnic and fusion apparel.', TRUE),
  ('BRD008', 'FreshBasket',  'Grocery & Organics',      'Farm-fresh pantry staples and produce boxes.', TRUE),
  ('BRD009', 'LuxeCare',     'Personal Care',           'Botanical bath, body, and grooming kits.', TRUE),
  ('BRD010', 'TechNest',     'Consumer Electronics',    'Smart desk gear and mobile accessories.', TRUE),
  ('BRD011', 'CraftAura',    'Artisan Decor',           'Handcrafted home accents and ceramics.', TRUE),
  ('BRD012', 'BloomBox',     'Gifting & Floral',        'Subscription bouquets and curated gift boxes.', TRUE),
  ('BRD013', 'SwiftBite',    'Snacks & Beverages',      'Healthy ready-to-eat snacks and mixes.', TRUE),
  ('BRD014', 'ZenPaws',      'Pet Care',                'Natural pet nutrition and grooming supplies.', TRUE),
  ('BRD015', 'ThreadLine',   'Fashion & Apparel',       'Tailored everyday menswear essentials.', TRUE),
  ('BRD016', 'VedaRoots',    'Ayurvedic Wellness',      'Traditional herbal supplements and teas.', TRUE),
  ('BRD017', 'AeroFit',      'Activewear',              'Breathable gym and running apparel.', TRUE),
  ('BRD018', 'SunSpice',     'Gourmet Food',            'Single-origin spices and artisanal sauces.', TRUE),
  ('BRD019', 'TerraBrew',    'Coffee & Tea',            'Small-batch roasted coffee and loose-leaf tea.', TRUE),
  ('BRD020', 'CrispKicks',   'Footwear',                'Lightweight sneakers and everyday footwear.', TRUE),
  -- 3 Two-resource brands
  ('BRD021', 'CloudWear',    'Athleisure & Apparel',    'High-volume comfortwear requiring dual coverage.', TRUE),
  ('BRD022', 'VelvetHome',   'Luxury Bedding',          'Premium linens and bedroom essentials.', TRUE),
  ('BRD023', 'BrightLeaf',   'Clean Beauty',            'Refillable clean skincare and haircare line.', TRUE),
  -- 2 Three-resource brands
  ('BRD024', 'PeakGear',     'Outdoor & Electronics',   'Flagship outdoor tech gear with 3-person pod.', TRUE),
  ('BRD025', 'NovaBeauty',   'Cosmetics & Skincare',    'Flagship high-order-volume beauty D2C brand.', TRUE)
ON CONFLICT (brand_code) DO UPDATE SET
  name = EXCLUDED.name,
  industry = EXCLUDED.industry,
  description = EXCLUDED.description,
  is_active = EXCLUDED.is_active;

-- -----------------------------------------------------------------------------
-- 5. Brand-Process mappings
-- -----------------------------------------------------------------------------
WITH bp_seed (brand_code, process_code) AS (
  VALUES
    -- Single-resource brands (each with 2–3 processes)
    ('BRD001', 'CS'), ('BRD001', 'ACC'), ('BRD001', 'NDR'),
    ('BRD002', 'CS'), ('BRD002', 'ACC'),
    ('BRD003', 'CS'), ('BRD003', 'RET'),
    ('BRD004', 'CS'), ('BRD004', 'NDR'),
    ('BRD005', 'CS'), ('BRD005', 'ACC'), ('BRD005', 'NDR'),
    ('BRD006', 'CS'), ('BRD006', 'NDR'),
    ('BRD007', 'CS'), ('BRD007', 'ACC'),
    ('BRD008', 'CS'), ('BRD008', 'NDR'), ('BRD008', 'RET'),
    ('BRD009', 'CS'), ('BRD009', 'ACC'),
    ('BRD010', 'CS'), ('BRD010', 'NDR'),
    ('BRD011', 'CS'), ('BRD011', 'RET'),
    ('BRD012', 'CS'), ('BRD012', 'ACC'),
    ('BRD013', 'CS'), ('BRD013', 'RET'),
    ('BRD014', 'CS'), ('BRD014', 'ACC'),
    ('BRD015', 'CS'), ('BRD015', 'NDR'),
    ('BRD016', 'CS'), ('BRD016', 'RET'),
    ('BRD017', 'CS'), ('BRD017', 'ACC'), ('BRD017', 'NDR'),
    ('BRD018', 'CS'), ('BRD018', 'NDR'),
    ('BRD019', 'CS'), ('BRD019', 'RET'),
    ('BRD020', 'CS'), ('BRD020', 'ACC'), ('BRD020', 'NDR'),
    -- Two-resource brands
    ('BRD021', 'CS'), ('BRD021', 'ACC'), ('BRD021', 'NDR'),
    ('BRD022', 'CS'), ('BRD022', 'ACC'), ('BRD022', 'RET'),
    ('BRD023', 'CS'), ('BRD023', 'NDR'), ('BRD023', 'RET'),
    -- Three-resource brands
    ('BRD024', 'CS'), ('BRD024', 'ACC'), ('BRD024', 'NDR'), ('BRD024', 'RET'),
    ('BRD025', 'CS'), ('BRD025', 'ACC'), ('BRD025', 'NDR'), ('BRD025', 'RET')
)
INSERT INTO public.brand_processes (brand_id, process_id, is_active)
SELECT b.id, p.id, TRUE
FROM bp_seed s
JOIN public.brands b ON b.brand_code = s.brand_code
JOIN public.processes p ON p.process_code = s.process_code
ON CONFLICT (brand_id, process_id) DO UPDATE SET is_active = TRUE;

-- -----------------------------------------------------------------------------
-- 6. Working Rules (diverse operating patterns + weekday/date overrides)
-- -----------------------------------------------------------------------------
WITH wr_seed (
  brand_code, process_code, operating_pattern, working_days,
  works_on_public_holidays, minimum_staff, weekday_overrides, date_overrides,
  shift_start, shift_end
) AS (
  VALUES
    -- Single-resource brands (examples covering all 4 operating patterns)
    ('BRD001', 'CS',  '365_days',                 ARRAY[1,2,3,4,5,6,7], TRUE,  1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD001', 'ACC', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),
    ('BRD001', 'NDR', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD002', 'CS',  '365_days',                 ARRAY[1,2,3,4,5,6,7], TRUE,  1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD002', 'ACC', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD003', 'CS',  'daily_except_holidays',    ARRAY[1,2,3,4,5,6,7], FALSE, 1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD003', 'RET', 'custom',                   ARRAY[1,2,3,4,5],     FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD004', 'CS',  'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '09:30'::time, '18:30'::time),
    ('BRD004', 'NDR', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD005', 'CS',  '365_days',                 ARRAY[1,2,3,4,5,6,7], TRUE,  1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD005', 'ACC', 'daily_except_holidays',    ARRAY[1,2,3,4,5,6,7], FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),
    ('BRD005', 'NDR', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD006', 'CS',  'daily_except_holidays',    ARRAY[1,2,3,4,5,6,7], FALSE, 1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD006', 'NDR', 'custom',                   ARRAY[1,3,4,5,6],     FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD007', 'CS',  'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD007', 'ACC', 'custom',                   ARRAY[1,2,3,4,5],     FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD008', 'CS',  '365_days',                 ARRAY[1,2,3,4,5,6,7], TRUE,  1, '{}'::jsonb, '[]'::jsonb, '08:00'::time, '17:00'::time),
    ('BRD008', 'NDR', 'daily_except_holidays',    ARRAY[1,2,3,4,5,6,7], FALSE, 1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD008', 'RET', 'custom',                   ARRAY[1,2,3,4,5],     FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD009', 'CS',  'daily_except_holidays',    ARRAY[1,2,3,4,5,6,7], FALSE, 1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD009', 'ACC', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD010', 'CS',  'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '09:30'::time, '18:30'::time),
    ('BRD010', 'NDR', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD011', 'CS',  'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '19:00'::time),
    ('BRD011', 'RET', 'custom',                   ARRAY[1,2,4,5],       FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD012', 'CS',  '365_days',                 ARRAY[1,2,3,4,5,6,7], TRUE,  1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD012', 'ACC', 'daily_except_holidays',    ARRAY[1,2,3,4,5,6,7], FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD013', 'CS',  'daily_except_holidays',    ARRAY[1,2,3,4,5,6,7], FALSE, 1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD013', 'RET', 'custom',                   ARRAY[1,2,3,4,5],     FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD014', 'CS',  '365_days',                 ARRAY[1,2,3,4,5,6,7], TRUE,  1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD014', 'ACC', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD015', 'CS',  'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '09:30'::time, '18:30'::time),
    ('BRD015', 'NDR', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD016', 'CS',  'daily_except_holidays',    ARRAY[1,2,3,4,5,6,7], FALSE, 1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD016', 'RET', 'custom',                   ARRAY[1,2,3,4,5],     FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD017', 'CS',  '365_days',                 ARRAY[1,2,3,4,5,6,7], TRUE,  1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD017', 'ACC', 'daily_except_holidays',    ARRAY[1,2,3,4,5,6,7], FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),
    ('BRD017', 'NDR', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD018', 'CS',  'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD018', 'NDR', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD019', 'CS',  'daily_except_holidays',    ARRAY[1,2,3,4,5,6,7], FALSE, 1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD019', 'RET', 'custom',                   ARRAY[1,2,3,4,5],     FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD020', 'CS',  '365_days',                 ARRAY[1,2,3,4,5,6,7], TRUE,  1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD020', 'ACC', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),
    ('BRD020', 'NDR', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    -- Two-resource brands (including minimum_staff = 2 scenario on BRD021 CS)
    ('BRD021', 'CS',  '365_days',                 ARRAY[1,2,3,4,5,6,7], TRUE,  2, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD021', 'ACC', 'daily_except_holidays',    ARRAY[1,2,3,4,5,6,7], FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),
    ('BRD021', 'NDR', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD022', 'CS',  '365_days',                 ARRAY[1,2,3,4,5,6,7], TRUE,  1, '{"1": 2, "6": 2}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD022', 'ACC', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),
    ('BRD022', 'RET', 'custom',                   ARRAY[1,2,3,4,5],     FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD023', 'CS',  'daily_except_holidays',    ARRAY[1,2,3,4,5,6,7], FALSE, 1, '{"1": 2}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD023', 'NDR', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),
    ('BRD023', 'RET', 'custom',                   ARRAY[1,2,3,4,5],     FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    -- Three-resource brands (high-volume multi-staff requirements + weekday & date overrides)
    ('BRD024', 'CS',  '365_days',                 ARRAY[1,2,3,4,5,6,7], TRUE,  2, '{"1": 3, "7": 2}'::jsonb, '[{"date": "2027-01-15", "minimum_staff": 3, "reason": "Mid-month sale peak"}]'::jsonb, '08:00'::time, '17:00'::time),
    ('BRD024', 'ACC', 'daily_except_holidays',    ARRAY[1,2,3,4,5,6,7], FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),
    ('BRD024', 'NDR', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),
    ('BRD024', 'RET', 'custom',                   ARRAY[1,2,3,4,5],     FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD025', 'CS',  '365_days',                 ARRAY[1,2,3,4,5,6,7], TRUE,  2, '{"1": 3, "5": 3}'::jsonb, '[{"date": "2027-01-26", "minimum_staff": 3, "reason": "Republic Day flash sale"}]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD025', 'ACC', 'daily_except_holidays',    ARRAY[1,2,3,4,5,6,7], FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),
    ('BRD025', 'NDR', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),
    ('BRD025', 'RET', 'custom',                   ARRAY[1,2,3,4,5],     FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time)
)
INSERT INTO public.working_rules (
  brand_process_id, operating_pattern, working_days, works_on_public_holidays,
  minimum_staff, weekday_staffing_overrides, date_staffing_overrides,
  shift_start, shift_end
)
SELECT
  bp.id, s.operating_pattern, s.working_days, s.works_on_public_holidays,
  s.minimum_staff, s.weekday_overrides, s.date_overrides,
  s.shift_start, s.shift_end
FROM wr_seed s
JOIN public.brands b ON b.brand_code = s.brand_code
JOIN public.processes p ON p.process_code = s.process_code
JOIN public.brand_processes bp ON bp.brand_id = b.id AND bp.process_id = p.id
ON CONFLICT (brand_process_id) DO UPDATE SET
  operating_pattern = EXCLUDED.operating_pattern,
  working_days = EXCLUDED.working_days,
  works_on_public_holidays = EXCLUDED.works_on_public_holidays,
  minimum_staff = EXCLUDED.minimum_staff,
  weekday_staffing_overrides = EXCLUDED.weekday_staffing_overrides,
  date_staffing_overrides = EXCLUDED.date_staffing_overrides,
  shift_start = EXCLUDED.shift_start,
  shift_end = EXCLUDED.shift_end;

-- -----------------------------------------------------------------------------
-- 7. Employee Resource Assignments
--    Safe idempotent insert: skips any row that already matches (employee, bp, active)
-- -----------------------------------------------------------------------------
WITH asgn_seed (
  employee_code, brand_code, process_code, assignment_type,
  allocation_percentage, shift_start, shift_end, effective_from
) AS (
  VALUES
    -- 20 Single-resource brands: EMP001..EMP020 each dedicated to BRD001..BRD020
    ('EMP001', 'BRD001', 'CS',  'primary', 60, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP001', 'BRD001', 'ACC', 'primary', 20, '10:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP001', 'BRD001', 'NDR', 'primary', 20, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP002', 'BRD002', 'CS',  'primary', 70, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP002', 'BRD002', 'ACC', 'primary', 30, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP003', 'BRD003', 'CS',  'primary', 75, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP003', 'BRD003', 'RET', 'primary', 25, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP004', 'BRD004', 'CS',  'primary', 70, '09:30'::time, '18:30'::time, '2026-01-01'::date),
    ('EMP004', 'BRD004', 'NDR', 'primary', 30, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP005', 'BRD005', 'CS',  'primary', 60, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP005', 'BRD005', 'ACC', 'primary', 20, '10:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP005', 'BRD005', 'NDR', 'primary', 20, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP006', 'BRD006', 'CS',  'primary', 70, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP006', 'BRD006', 'NDR', 'primary', 30, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP007', 'BRD007', 'CS',  'primary', 70, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP007', 'BRD007', 'ACC', 'primary', 30, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP008', 'BRD008', 'CS',  'primary', 50, '08:00'::time, '17:00'::time, '2026-01-01'::date),
    ('EMP008', 'BRD008', 'NDR', 'primary', 25, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP008', 'BRD008', 'RET', 'primary', 25, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP009', 'BRD009', 'CS',  'primary', 65, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP009', 'BRD009', 'ACC', 'primary', 35, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP010', 'BRD010', 'CS',  'primary', 70, '09:30'::time, '18:30'::time, '2026-01-01'::date),
    ('EMP010', 'BRD010', 'NDR', 'primary', 30, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP011', 'BRD011', 'CS',  'primary', 75, '10:00'::time, '19:00'::time, '2026-01-01'::date),
    ('EMP011', 'BRD011', 'RET', 'primary', 25, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP012', 'BRD012', 'CS',  'primary', 70, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP012', 'BRD012', 'ACC', 'primary', 30, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP013', 'BRD013', 'CS',  'primary', 75, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP013', 'BRD013', 'RET', 'primary', 25, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP014', 'BRD014', 'CS',  'primary', 70, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP014', 'BRD014', 'ACC', 'primary', 30, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP015', 'BRD015', 'CS',  'primary', 70, '09:30'::time, '18:30'::time, '2026-01-01'::date),
    ('EMP015', 'BRD015', 'NDR', 'primary', 30, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP016', 'BRD016', 'CS',  'primary', 75, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP016', 'BRD016', 'RET', 'primary', 25, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    -- Rahul Sharma manages 3 processes on AeroFit
    ('EMP017', 'BRD017', 'CS',  'primary', 50, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP017', 'BRD017', 'ACC', 'primary', 25, '10:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP017', 'BRD017', 'NDR', 'primary', 25, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP018', 'BRD018', 'CS',  'primary', 70, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP018', 'BRD018', 'NDR', 'primary', 30, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP019', 'BRD019', 'CS',  'primary', 75, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP019', 'BRD019', 'RET', 'primary', 25, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP020', 'BRD020', 'CS',  'primary', 55, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP020', 'BRD020', 'ACC', 'primary', 25, '10:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP020', 'BRD020', 'NDR', 'primary', 20, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    -- Two-resource brand BRD021 (CloudWear): CS requires min 2 staff; only EMP021 & EMP022 assigned
    ('EMP021', 'BRD021', 'CS',  'primary', 65, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP021', 'BRD021', 'ACC', 'primary', 35, '10:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP022', 'BRD021', 'CS',  'primary', 50, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP022', 'BRD021', 'NDR', 'primary', 25, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    -- Two-resource brand BRD022 (VelvetHome)
    ('EMP023', 'BRD022', 'CS',  'primary', 65, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP023', 'BRD022', 'RET', 'primary', 35, '10:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP024', 'BRD022', 'CS',  'backup',  30, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP024', 'BRD022', 'ACC', 'primary', 45, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    -- Two-resource brand BRD023 (BrightLeaf)
    ('EMP025', 'BRD023', 'CS',  'primary', 65, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP025', 'BRD023', 'RET', 'primary', 35, '10:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP026', 'BRD023', 'CS',  'backup',  35, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP026', 'BRD023', 'NDR', 'primary', 40, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    -- Three-resource brand BRD024 (PeakGear)
    ('EMP027', 'BRD024', 'CS',  'primary', 75, '08:00'::time, '17:00'::time, '2026-01-01'::date),
    ('EMP027', 'BRD024', 'NDR', 'backup',  25, '10:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP028', 'BRD024', 'CS',  'primary', 60, '08:00'::time, '17:00'::time, '2026-01-01'::date),
    ('EMP028', 'BRD024', 'ACC', 'primary', 40, '10:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP029', 'BRD024', 'RET', 'primary', 45, '10:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP029', 'BRD024', 'NDR', 'primary', 30, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    -- Three-resource brand BRD025 (NovaBeauty)
    ('EMP030', 'BRD025', 'CS',  'primary', 80, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP030', 'BRD025', 'ACC', 'backup',  20, '10:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP031', 'BRD025', 'CS',  'primary', 60, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP031', 'BRD025', 'ACC', 'primary', 40, '10:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP032', 'BRD025', 'NDR', 'primary', 45, '10:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP032', 'BRD025', 'RET', 'primary', 30, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    -- Cross-brand backup assignments strictly within multi-resource brands
    -- (Preserves exact 20 single-resource / 5 multi-resource = 80% distribution)
    ('EMP022', 'BRD024', 'CS',  'backup',  25, '08:00'::time, '17:00'::time, '2026-01-01'::date),
    ('EMP024', 'BRD025', 'RET', 'backup',  25, '10:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP026', 'BRD025', 'CS',  'backup',  25, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP029', 'BRD022', 'CS',  'backup',  25, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP032', 'BRD023', 'CS',  'backup',  25, '09:00'::time, '18:00'::time, '2026-01-01'::date)
)
INSERT INTO public.employee_assignments (
  employee_id, brand_process_id, assignment_type, allocation_percentage,
  shift_start, shift_end, effective_from, is_active
)
SELECT
  e.id, bp.id, s.assignment_type, s.allocation_percentage,
  s.shift_start, s.shift_end, s.effective_from, TRUE
FROM asgn_seed s
JOIN public.employees e ON e.employee_code = s.employee_code
JOIN public.brands b ON b.brand_code = s.brand_code
JOIN public.processes p ON p.process_code = s.process_code
JOIN public.brand_processes bp ON bp.brand_id = b.id AND bp.process_id = p.id
WHERE NOT EXISTS (
  SELECT 1
  FROM public.employee_assignments ea
  WHERE ea.employee_id = e.id
    AND ea.brand_process_id = bp.id
    AND ea.is_active = TRUE
);

-- -----------------------------------------------------------------------------
-- 8. Employee Availability (recurring mandatory/preferred + specific dates)
-- -----------------------------------------------------------------------------
WITH avail_seed (
  employee_code, availability_type, weekday, start_date, end_date,
  is_available, is_mandatory, reason
) AS (
  VALUES
    ('EMP001', 'recurring_weekday', 7,    NULL::date,         NULL::date,         FALSE, TRUE,  'Mandatory weekly off entitlement on Sunday'),
    ('EMP004', 'recurring_weekday', 2,    NULL::date,         NULL::date,         FALSE, TRUE,  'Recurring Tuesday unavailability for academic class'),
    ('EMP006', 'recurring_weekday', 6,    NULL::date,         NULL::date,         FALSE, TRUE,  'Two weekly offs per policy (Sat & Sun)'),
    ('EMP006', 'recurring_weekday', 7,    NULL::date,         NULL::date,         FALSE, TRUE,  'Two weekly offs per policy (Sat & Sun)'),
    ('EMP016', 'recurring_weekday', 6,    NULL::date,         NULL::date,         FALSE, FALSE, 'Prefers Saturdays off when coverage permits'),
    ('EMP022', 'date_range',        NULL, '2027-01-22'::date, '2027-01-23'::date, FALSE, TRUE,  'Scheduled medical appointment and recovery'),
    ('EMP027', 'date_range',        NULL, '2027-01-14'::date, '2027-01-15'::date, FALSE, TRUE,  'Unavailable during PeakGear sale peak (intentional conflict scenario)'),
    ('EMP030', 'recurring_weekday', 7,    NULL::date,         NULL::date,         FALSE, TRUE,  'Mandatory Sunday off entitlement')
)
INSERT INTO public.employee_availability (
  employee_id, availability_type, weekday, start_date, end_date,
  is_available, is_mandatory, reason
)
SELECT
  e.id, s.availability_type, s.weekday, s.start_date, s.end_date,
  s.is_available, s.is_mandatory, s.reason
FROM avail_seed s
JOIN public.employees e ON e.employee_code = s.employee_code
WHERE NOT EXISTS (
  SELECT 1
  FROM public.employee_availability ea
  WHERE ea.employee_id = e.id
    AND ea.availability_type = s.availability_type
    AND ea.weekday IS NOT DISTINCT FROM s.weekday
    AND ea.start_date IS NOT DISTINCT FROM s.start_date
    AND ea.end_date IS NOT DISTINCT FROM s.end_date
);

-- -----------------------------------------------------------------------------
-- 9. Employee Leaves (includes active today 2026-12-24 & January 2027 conflicts)
-- -----------------------------------------------------------------------------
WITH leave_seed (employee_code, leave_type, start_date, end_date, reason, status) AS (
  VALUES
    -- Active approved leaves spanning 2026-12-24 (demo assessment date)
    ('EMP005', 'sick_leave',    '2026-12-24'::date, '2026-12-25'::date, 'Viral fever recovery', 'approved'),
    ('EMP014', 'planned_leave', '2026-12-23'::date, '2026-12-26'::date, 'Year-end family travel', 'approved'),

    -- Intentional Phase 2 coverage shortage scenarios in January 2027:
    -- 1. EMP001 (only employee on BRD001 UrbanWear 365-day CS)
    ('EMP001', 'planned_leave', '2027-01-18'::date, '2027-01-20'::date, 'Annual family trip', 'approved'),
    -- 2. EMP021 (CloudWear CS requires min_staff = 2, only EMP021 & EMP022 assigned)
    ('EMP021', 'planned_leave', '2027-01-11'::date, '2027-01-13'::date, 'Personal commitment', 'approved'),
    -- 3. EMP031 (NovaBeauty CS requires 3 on Fri 2027-01-15)
    ('EMP031', 'comp_off',      '2027-01-15'::date, '2027-01-15'::date, 'Comp-off for working Christmas holiday', 'approved'),

    -- Additional approved comp-off & planned leave
    ('EMP008', 'comp_off',      '2027-01-05'::date, '2027-01-05'::date, 'Comp-off for New Year Day shift', 'approved'),
    ('EMP012', 'casual_leave',  '2027-01-29'::date, '2027-01-29'::date, 'Bank and documentation work', 'approved'),

    -- Pending leave requests (not mandatory unavailability until approved)
    ('EMP003', 'planned_leave', '2027-01-25'::date, '2027-01-27'::date, 'Long weekend travel request', 'pending'),
    ('EMP028', 'casual_leave',  '2027-01-19'::date, '2027-01-19'::date, 'Family function', 'pending'),
    ('EMP017', 'planned_leave', '2027-02-04'::date, '2027-02-06'::date, 'Outstation wedding', 'pending'),

    -- Rejected & cancelled examples
    ('EMP022', 'casual_leave',  '2027-01-12'::date, '2027-01-12'::date, 'Overlaps with EMP021 leave on CloudWear', 'rejected'),
    ('EMP010', 'sick_leave',    '2026-12-10'::date, '2026-12-10'::date, 'Cancelled by manager after shift swap', 'cancelled')
)
INSERT INTO public.leaves (employee_id, leave_type, start_date, end_date, reason, status)
SELECT e.id, s.leave_type, s.start_date, s.end_date, s.reason, s.status
FROM leave_seed s
JOIN public.employees e ON e.employee_code = s.employee_code
WHERE NOT EXISTS (
  SELECT 1
  FROM public.leaves l
  WHERE l.employee_id = e.id
    AND l.start_date = s.start_date
    AND l.end_date = s.end_date
    AND l.leave_type = s.leave_type
);

-- -----------------------------------------------------------------------------
-- 10. Public Holidays (illustrative 2026–2027 calendar, demo month January 2027)
-- -----------------------------------------------------------------------------
INSERT INTO public.holidays (name, holiday_date, description) VALUES
  ('Christmas Day',        '2026-12-25', 'Public holiday. 365-day brands continue operating.'),
  ('New Year''s Day',      '2027-01-01', 'Demo month holiday. Closed for holiday-observing processes.'),
  ('Makar Sankranti',      '2027-01-14', 'Regional festival (illustrative demo holiday).'),
  ('Republic Day',         '2027-01-26', 'National public holiday (illustrative demo holiday).'),
  ('Holi',                 '2027-03-22', 'Festival of colors (illustrative demo holiday).'),
  ('Independence Day',     '2027-08-15', 'National public holiday.'),
  ('Gandhi Jayanti',       '2027-10-02', 'National public holiday.'),
  ('Diwali',               '2027-10-29', 'Festival of lights (illustrative demo holiday).')
ON CONFLICT (holiday_date) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description;

COMMIT;
