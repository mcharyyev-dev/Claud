-- ============================================================================
-- Multi-Tenant Transport & Tourism CRM / Dispatch System — UAE Market
-- PostgreSQL 15+ schema
--
-- Multi-tenancy model: shared database, shared schema, tenant discriminator
-- column (company_id) on every tenant-owned table, enforced with Row-Level
-- Security (RLS). The application sets per-transaction GUCs:
--
--   SET LOCAL app.company_id      = '<uuid of the caller''s company>';
--   SET LOCAL app.is_super_admin  = 'true' | 'false';
--
-- The Super Admin (Umumy Admin) bypasses tenant isolation and sees the
-- global database: all companies, their staff, fleets, and bookings.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";   -- gen_random_uuid()

-- ----------------------------------------------------------------------------
-- ENUMS
-- ----------------------------------------------------------------------------

CREATE TYPE user_role AS ENUM (
  'SUPER_ADMIN',   -- platform owner; not attached to any company
  'ADMIN',         -- Firmanyň ýolbaşçysy — full control of own company
  'OPERATION',     -- bookings, daily dispatch, programs, statuses
  'ACCOUNTANT',    -- Buhgalter — invoicing, payments, VAT
  'DRIVER',        -- Şofýor — assigned trips, routes, status updates
  'GUIDE'          -- Ekskursiýa ýolbaşçysy — tour programs, groups
);

CREATE TYPE company_status   AS ENUM ('PENDING_APPROVAL', 'ACTIVE', 'SUSPENDED', 'CLOSED');
CREATE TYPE contract_party   AS ENUM ('SUPPLIER', 'CUSTOMER');
CREATE TYPE contract_status  AS ENUM ('DRAFT', 'ACTIVE', 'EXPIRED', 'TERMINATED');
CREATE TYPE program_type     AS ENUM ('TOUR', 'TRANSFER', 'CHARTER', 'SCHEDULED_ROUTE');
CREATE TYPE booking_status   AS ENUM ('INQUIRY', 'QUOTED', 'CONFIRMED', 'DISPATCHED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'NO_SHOW');
CREATE TYPE trip_status      AS ENUM ('PENDING_DISPATCH', 'ASSIGNED', 'ACCEPTED', 'EN_ROUTE_TO_PICKUP', 'STARTED', 'COMPLETED', 'CANCELLED');
CREATE TYPE vehicle_status   AS ENUM ('ACTIVE', 'MAINTENANCE', 'RETIRED');
CREATE TYPE staff_status     AS ENUM ('ACTIVE', 'ON_LEAVE', 'INACTIVE');
CREATE TYPE invoice_status   AS ENUM ('DRAFT', 'ISSUED', 'PARTIALLY_PAID', 'PAID', 'VOID');
CREATE TYPE invoice_direction AS ENUM ('RECEIVABLE', 'PAYABLE');  -- customer vs supplier
CREATE TYPE payment_method   AS ENUM ('CASH', 'CARD', 'BANK_TRANSFER', 'CHEQUE', 'ONLINE');
CREATE TYPE notification_channel AS ENUM ('PUSH', 'SMS', 'WHATSAPP', 'EMAIL', 'IN_APP');
CREATE TYPE notification_status  AS ENUM ('QUEUED', 'SENT', 'DELIVERED', 'READ', 'FAILED');

-- ----------------------------------------------------------------------------
-- 0. TENANTS — registered companies (firmalar)
-- ----------------------------------------------------------------------------

CREATE TABLE companies (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name              text NOT NULL,
  legal_name        text,
  trade_license_no  text,                       -- UAE trade license
  trn               text,                       -- UAE Tax Registration Number (VAT)
  default_vat_rate  numeric(5,2) NOT NULL DEFAULT 5.00,   -- UAE VAT 5%
  currency          char(3) NOT NULL DEFAULT 'AED',
  timezone          text NOT NULL DEFAULT 'Asia/Dubai',
  contact_email     text,
  contact_phone     text,
  status            company_status NOT NULL DEFAULT 'PENDING_APPROVAL',
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 1. USERS & ROLES
--    Super Admin rows have company_id NULL; every other role belongs to a
--    company. One user = one role within one company (simple + auditable).
-- ----------------------------------------------------------------------------

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    uuid REFERENCES companies(id) ON DELETE CASCADE,
  role          user_role NOT NULL,
  email         text NOT NULL,
  phone         text,
  password_hash text NOT NULL,
  full_name     text NOT NULL,
  locale        text NOT NULL DEFAULT 'en',       -- UI language (en, ru, tk, ar…)
  status        staff_status NOT NULL DEFAULT 'ACTIVE',
  last_login_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  -- SUPER_ADMIN is global (no company); all other roles must have a company
  CONSTRAINT users_tenancy_chk CHECK (
    (role = 'SUPER_ADMIN' AND company_id IS NULL) OR
    (role <> 'SUPER_ADMIN' AND company_id IS NOT NULL)
  ),
  CONSTRAINT users_email_per_tenant UNIQUE (company_id, email)
);
CREATE INDEX idx_users_company ON users (company_id, role);

-- Driver profile (Şofýor) — 1:1 with a users row of role DRIVER
CREATE TABLE driver_profiles (
  user_id            uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  company_id         uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  license_no         text NOT NULL,
  license_expiry     date,
  license_classes    text[] NOT NULL DEFAULT '{}',   -- e.g. {LIGHT,HEAVY_BUS}
  languages          text[] NOT NULL DEFAULT '{}',   -- ISO codes: {en,ar,ru,tk}
  home_district_id   uuid,                           -- FK added after districts
  rating             numeric(3,2) NOT NULL DEFAULT 5.00,
  status             staff_status NOT NULL DEFAULT 'ACTIVE'
);

-- Tour guide profile (Ekskursiýa ýolbaşçysy)
CREATE TABLE guide_profiles (
  user_id          uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  company_id       uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  languages        text[] NOT NULL DEFAULT '{}',
  specialisations  text[] NOT NULL DEFAULT '{}',     -- {city_tour,desert_safari,museum}
  guide_license_no text,                             -- DTCM guide license
  rating           numeric(3,2) NOT NULL DEFAULT 5.00,
  status           staff_status NOT NULL DEFAULT 'ACTIVE'
);

-- Working shifts (recurring weekly pattern) — availability source of truth
CREATE TABLE staff_shifts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  weekday     smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),  -- 0=Sunday
  starts_at   time NOT NULL,
  ends_at     time NOT NULL
);
CREATE INDEX idx_shifts_user ON staff_shifts (company_id, user_id, weekday);

-- Time off / leave overrides
CREATE TABLE staff_time_off (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  starts_at   timestamptz NOT NULL,
  ends_at     timestamptz NOT NULL,
  reason      text
);
CREATE INDEX idx_time_off_user ON staff_time_off (company_id, user_id, starts_at, ends_at);

-- ----------------------------------------------------------------------------
-- 2. LOCATIONS — Cities and Districts/Regions
--    company_id NULL  => shared platform reference data (Dubai, Abu Dhabi…)
--    company_id set   => tenant-specific custom location
-- ----------------------------------------------------------------------------

CREATE TABLE cities (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid REFERENCES companies(id) ON DELETE CASCADE,  -- NULL = shared
  name        text NOT NULL,                    -- Dubai, Abu Dhabi, Sharjah…
  country     char(2) NOT NULL DEFAULT 'AE',
  UNIQUE (company_id, name)
);

CREATE TABLE districts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid REFERENCES companies(id) ON DELETE CASCADE,  -- NULL = shared
  city_id     uuid NOT NULL REFERENCES cities(id) ON DELETE CASCADE,
  name        text NOT NULL,                    -- Marina, Downtown, Deira…
  lat         double precision,                 -- centroid, for route scoring
  lng         double precision,
  UNIQUE (city_id, company_id, name)
);
CREATE INDEX idx_districts_city ON districts (city_id);

ALTER TABLE driver_profiles
  ADD CONSTRAINT fk_driver_home_district
  FOREIGN KEY (home_district_id) REFERENCES districts(id) ON DELETE SET NULL;

-- ----------------------------------------------------------------------------
-- 3. FLEET MANAGEMENT
-- ----------------------------------------------------------------------------

-- Vehicle types (Maşynlaryň görnüşleri): Sedan, SUV, Van, Coaster, Luxury Bus
CREATE TABLE vehicle_types (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id       uuid REFERENCES companies(id) ON DELETE CASCADE,  -- NULL = shared
  name             text NOT NULL,               -- 'Sedan', 'SUV', 'Van', 'Coaster', 'Luxury Bus'
  pax_capacity     smallint NOT NULL,
  luggage_capacity smallint NOT NULL DEFAULT 0,
  license_class    text NOT NULL DEFAULT 'LIGHT',  -- driver license class required
  UNIQUE (company_id, name)
);

-- Vehicle inventory (Maşynlaryň atlary, plate numbers)
CREATE TABLE vehicles (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id       uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  vehicle_type_id  uuid NOT NULL REFERENCES vehicle_types(id),
  name             text NOT NULL,               -- 'Coaster #3', 'GMC Yukon White'
  plate_number     text NOT NULL,
  plate_emirate    text,                        -- DXB, AUH, SHJ…
  model_year       smallint,
  pax_capacity     smallint,                    -- overrides type capacity if set
  status           vehicle_status NOT NULL DEFAULT 'ACTIVE',
  insurance_expiry date,
  registration_expiry date,
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, plate_number)
);
CREATE INDEX idx_vehicles_company_type ON vehicles (company_id, vehicle_type_id, status);

-- Real-time position + current destination ("nirä gitmeli") — one row per
-- vehicle, upserted by the driver app; feeds the live fleet map.
CREATE TABLE vehicle_live_state (
  vehicle_id       uuid PRIMARY KEY REFERENCES vehicles(id) ON DELETE CASCADE,
  company_id       uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  lat              double precision,
  lng              double precision,
  heading          smallint,
  current_trip_id  uuid,                        -- FK added after trips
  destination_district_id uuid REFERENCES districts(id),
  reported_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE vehicle_maintenance_windows (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  vehicle_id  uuid NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  starts_at   timestamptz NOT NULL,
  ends_at     timestamptz NOT NULL,
  note        text
);
CREATE INDEX idx_maintenance_vehicle ON vehicle_maintenance_windows (vehicle_id, starts_at, ends_at);

-- ----------------------------------------------------------------------------
-- 4. PROGRAMS — tour packages, itineraries, transfer products
-- ----------------------------------------------------------------------------

CREATE TABLE programs (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id         uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name               text NOT NULL,             -- 'Dubai City Tour', 'DXB Airport → Marina'
  type               program_type NOT NULL DEFAULT 'TOUR',
  description        text,
  duration_minutes   int NOT NULL DEFAULT 240,
  base_price         numeric(12,2) NOT NULL DEFAULT 0,
  requires_guide     boolean NOT NULL DEFAULT false,
  default_vehicle_type_id uuid REFERENCES vehicle_types(id),
  active             boolean NOT NULL DEFAULT true,
  created_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_programs_company ON programs (company_id, active);

-- Ordered itinerary stops of a program
CREATE TABLE program_stops (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  program_id    uuid NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  seq           smallint NOT NULL,
  district_id   uuid REFERENCES districts(id),
  title         text NOT NULL,                  -- 'Burj Khalifa photo stop'
  offset_minutes int NOT NULL DEFAULT 0,        -- minutes from trip start
  dwell_minutes  int NOT NULL DEFAULT 0,
  UNIQUE (program_id, seq)
);

-- ----------------------------------------------------------------------------
-- 5. CONTRACTS — supplier & customer agreements with custom rates + VAT
-- ----------------------------------------------------------------------------

CREATE TABLE contracts (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id     uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  party_type     contract_party NOT NULL,       -- SUPPLIER | CUSTOMER
  party_name     text NOT NULL,                 -- counterparty legal name
  party_trn      text,                          -- counterparty VAT TRN
  contact_email  text,
  contact_phone  text,
  starts_on      date NOT NULL,
  ends_on        date NOT NULL,
  vat_rate       numeric(5,2) NOT NULL DEFAULT 5.00,   -- UAE VAT, default 5%
  currency       char(3) NOT NULL DEFAULT 'AED',
  credit_days    smallint NOT NULL DEFAULT 30,
  status         contract_status NOT NULL DEFAULT 'DRAFT',
  notes          text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_on >= starts_on)
);
CREATE INDEX idx_contracts_company ON contracts (company_id, party_type, status);

-- Custom pricing per (program × vehicle type) inside a contract
CREATE TABLE contract_rates (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id       uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  contract_id      uuid NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
  program_id       uuid NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  vehicle_type_id  uuid NOT NULL REFERENCES vehicle_types(id),
  rate             numeric(12,2) NOT NULL,       -- net rate excl. VAT
  rate_basis       text NOT NULL DEFAULT 'PER_VEHICLE',  -- PER_VEHICLE | PER_PAX | PER_HOUR
  UNIQUE (contract_id, program_id, vehicle_type_id)
);

-- ----------------------------------------------------------------------------
-- 6. BOOKINGS & TRIPS (dispatch units)
-- ----------------------------------------------------------------------------

CREATE TABLE bookings (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id            uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  ref                   text NOT NULL,                    -- human ref: BK-2026-00042
  contract_id           uuid REFERENCES contracts(id),    -- customer contract (optional walk-in)
  program_id            uuid NOT NULL REFERENCES programs(id),
  vehicle_type_id       uuid NOT NULL REFERENCES vehicle_types(id),  -- requirement
  starts_at             timestamptz NOT NULL,
  ends_at               timestamptz,                      -- derived from program duration if NULL
  pax_adults            smallint NOT NULL DEFAULT 1,
  pax_children          smallint NOT NULL DEFAULT 0,
  pickup_district_id    uuid REFERENCES districts(id),
  pickup_details        text,                             -- hotel name, flight no…
  dropoff_district_id   uuid REFERENCES districts(id),
  required_languages    text[] NOT NULL DEFAULT '{}',     -- hard requirement
  preferred_languages   text[] NOT NULL DEFAULT '{}',     -- soft preference
  guest_name            text,
  guest_phone           text,
  price_net             numeric(12,2) NOT NULL DEFAULT 0,
  vat_rate              numeric(5,2) NOT NULL DEFAULT 5.00,
  vat_amount            numeric(12,2) GENERATED ALWAYS AS (round(price_net * vat_rate / 100.0, 2)) STORED,
  price_gross           numeric(12,2) GENERATED ALWAYS AS (round(price_net * (1 + vat_rate / 100.0), 2)) STORED,
  status                booking_status NOT NULL DEFAULT 'INQUIRY',
  notes                 text,
  created_by            uuid REFERENCES users(id),
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, ref)
);
CREATE INDEX idx_bookings_company_date ON bookings (company_id, starts_at);
CREATE INDEX idx_bookings_status ON bookings (company_id, status);

-- A trip is the dispatched execution of a booking: vehicle + driver (+ guide).
-- Kept separate from bookings so a multi-day booking can spawn several trips.
CREATE TABLE trips (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id     uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  booking_id     uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  vehicle_id     uuid REFERENCES vehicles(id),
  driver_id      uuid REFERENCES users(id),
  guide_id       uuid REFERENCES users(id),
  planned_start  timestamptz NOT NULL,
  planned_end    timestamptz NOT NULL,
  actual_start   timestamptz,
  actual_end     timestamptz,
  status         trip_status NOT NULL DEFAULT 'PENDING_DISPATCH',
  dispatch_score numeric(6,2),                  -- score the dispatcher assigned
  dispatch_mode  text NOT NULL DEFAULT 'AUTO',  -- AUTO | MANUAL
  created_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (planned_end > planned_start)
);
-- The overlap checks that keep the dispatcher honest:
CREATE INDEX idx_trips_vehicle_window ON trips (vehicle_id, planned_start, planned_end)
  WHERE status NOT IN ('CANCELLED', 'COMPLETED');
CREATE INDEX idx_trips_driver_window  ON trips (driver_id, planned_start, planned_end)
  WHERE status NOT IN ('CANCELLED', 'COMPLETED');
CREATE INDEX idx_trips_guide_window   ON trips (guide_id, planned_start, planned_end)
  WHERE status NOT IN ('CANCELLED', 'COMPLETED');
CREATE INDEX idx_trips_company_day    ON trips (company_id, planned_start);

ALTER TABLE vehicle_live_state
  ADD CONSTRAINT fk_live_state_trip
  FOREIGN KEY (current_trip_id) REFERENCES trips(id) ON DELETE SET NULL;

-- Immutable audit trail of every trip status change (driver app events)
CREATE TABLE trip_status_events (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  trip_id     uuid NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  status      trip_status NOT NULL,
  by_user_id  uuid REFERENCES users(id),
  lat         double precision,
  lng         double precision,
  at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_trip_events_trip ON trip_status_events (trip_id, at);

-- ----------------------------------------------------------------------------
-- 7. NOTIFICATIONS — dispatch payloads pushed to drivers/guides
-- ----------------------------------------------------------------------------

CREATE TABLE notifications (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  trip_id      uuid REFERENCES trips(id) ON DELETE CASCADE,
  channel      notification_channel NOT NULL DEFAULT 'PUSH',
  title        text NOT NULL,
  payload      jsonb NOT NULL,                  -- full trip sheet (see dispatcher)
  status       notification_status NOT NULL DEFAULT 'QUEUED',
  sent_at      timestamptz,
  read_at      timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_notifications_user ON notifications (user_id, status, created_at);

-- ----------------------------------------------------------------------------
-- 8. FINANCE — invoices & payments (Accounter module)
-- ----------------------------------------------------------------------------

CREATE TABLE invoices (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  number        text NOT NULL,                  -- INV-2026-0001
  direction     invoice_direction NOT NULL,     -- RECEIVABLE (customer) | PAYABLE (supplier)
  contract_id   uuid REFERENCES contracts(id),
  issued_on     date NOT NULL DEFAULT CURRENT_DATE,
  due_on        date NOT NULL,
  currency      char(3) NOT NULL DEFAULT 'AED',
  subtotal_net  numeric(12,2) NOT NULL DEFAULT 0,
  vat_amount    numeric(12,2) NOT NULL DEFAULT 0,
  total_gross   numeric(12,2) NOT NULL DEFAULT 0,
  status        invoice_status NOT NULL DEFAULT 'DRAFT',
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, number)
);

CREATE TABLE invoice_lines (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  invoice_id   uuid NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  booking_id   uuid REFERENCES bookings(id),
  description  text NOT NULL,
  qty          numeric(10,2) NOT NULL DEFAULT 1,
  unit_net     numeric(12,2) NOT NULL,
  vat_rate     numeric(5,2) NOT NULL DEFAULT 5.00,
  line_net     numeric(12,2) GENERATED ALWAYS AS (round(qty * unit_net, 2)) STORED,
  line_vat     numeric(12,2) GENERATED ALWAYS AS (round(qty * unit_net * vat_rate / 100.0, 2)) STORED
);

CREATE TABLE payments (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  invoice_id   uuid NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  amount       numeric(12,2) NOT NULL,
  method       payment_method NOT NULL DEFAULT 'BANK_TRANSFER',
  reference    text,
  paid_at      timestamptz NOT NULL DEFAULT now(),
  recorded_by  uuid REFERENCES users(id)
);

-- ----------------------------------------------------------------------------
-- 9. AUDIT LOG — includes Super Admin cross-tenant access (compliance)
-- ----------------------------------------------------------------------------

CREATE TABLE audit_log (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_id   uuid,                            -- tenant whose data was touched (NULL = platform)
  actor_id     uuid REFERENCES users(id),
  action       text NOT NULL,                   -- 'booking.update', 'superadmin.impersonate'…
  entity       text,
  entity_id    uuid,
  detail       jsonb,
  at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_company ON audit_log (company_id, at);

-- ----------------------------------------------------------------------------
-- 10. ROW-LEVEL SECURITY — the database-side tenant wall
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION app_current_company() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.company_id', true), '')::uuid
$$;

CREATE OR REPLACE FUNCTION app_is_super_admin() RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT coalesce(current_setting('app.is_super_admin', true), 'false') = 'true'
$$;

-- Apply the same isolation policy to every tenant-owned table.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'users','driver_profiles','guide_profiles','staff_shifts','staff_time_off',
    'vehicle_types','vehicles','vehicle_live_state','vehicle_maintenance_windows',
    'cities','districts','programs','program_stops','contracts','contract_rates',
    'bookings','trips','trip_status_events','notifications',
    'invoices','invoice_lines','payments'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    -- Tenants see their own rows; shared reference rows (company_id IS NULL on
    -- cities/districts/vehicle_types/users-superadmin) are readable by all;
    -- the Super Admin sees everything.
    EXECUTE format($p$
      CREATE POLICY tenant_isolation ON %I
      USING (
        app_is_super_admin()
        OR company_id = app_current_company()
        OR company_id IS NULL
      )
      WITH CHECK (
        app_is_super_admin()
        OR company_id = app_current_company()
      )
    $p$, t);
  END LOOP;
END $$;

-- companies table: tenants see only themselves; Super Admin sees all.
ALTER TABLE companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE companies FORCE ROW LEVEL SECURITY;
CREATE POLICY company_isolation ON companies
  USING (app_is_super_admin() OR id = app_current_company());

-- audit_log: append-only for tenants, full read for Super Admin.
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log FORCE ROW LEVEL SECURITY;
CREATE POLICY audit_read  ON audit_log FOR SELECT
  USING (app_is_super_admin() OR company_id = app_current_company());
CREATE POLICY audit_write ON audit_log FOR INSERT
  WITH CHECK (app_is_super_admin() OR company_id = app_current_company());

-- ----------------------------------------------------------------------------
-- 11. REPORTING VIEWS — dashboard & report generator building blocks
-- ----------------------------------------------------------------------------

-- Financials: revenue, VAT collected, per month (RECEIVABLE invoices)
CREATE VIEW v_revenue_monthly AS
SELECT company_id,
       date_trunc('month', issued_on)::date AS month,
       sum(subtotal_net)                    AS revenue_net,
       sum(vat_amount)                      AS vat_collected,
       sum(total_gross)                     AS revenue_gross
FROM invoices
WHERE direction = 'RECEIVABLE' AND status IN ('ISSUED','PARTIALLY_PAID','PAID')
GROUP BY company_id, 2;

-- Fleet utilization %: booked hours vs. available hours (12h/day baseline)
CREATE VIEW v_fleet_utilization AS
SELECT v.company_id,
       v.id AS vehicle_id,
       v.name,
       date_trunc('day', t.planned_start)::date AS day,
       round(sum(EXTRACT(EPOCH FROM (t.planned_end - t.planned_start)) / 3600.0)::numeric, 2) AS booked_hours,
       round((sum(EXTRACT(EPOCH FROM (t.planned_end - t.planned_start)) / 3600.0) / 12.0 * 100)::numeric, 1) AS utilization_pct
FROM vehicles v
JOIN trips t ON t.vehicle_id = v.id AND t.status NOT IN ('CANCELLED')
GROUP BY v.company_id, v.id, v.name, 4;

-- Driver performance: completed trips, punctuality, rating
CREATE VIEW v_driver_performance AS
SELECT u.company_id,
       u.id AS driver_id,
       u.full_name,
       count(*) FILTER (WHERE t.status = 'COMPLETED')                    AS trips_completed,
       count(*) FILTER (WHERE t.actual_start > t.planned_start + interval '10 min') AS late_starts,
       dp.rating
FROM users u
JOIN driver_profiles dp ON dp.user_id = u.id
LEFT JOIN trips t ON t.driver_id = u.id
GROUP BY u.company_id, u.id, u.full_name, dp.rating;

-- Popular tour programs
CREATE VIEW v_popular_programs AS
SELECT b.company_id,
       p.id AS program_id,
       p.name,
       count(*)          AS bookings_count,
       sum(b.pax_adults + b.pax_children) AS total_pax,
       sum(b.price_net)  AS revenue_net
FROM bookings b
JOIN programs p ON p.id = b.program_id
WHERE b.status NOT IN ('CANCELLED','NO_SHOW')
GROUP BY b.company_id, p.id, p.name;
