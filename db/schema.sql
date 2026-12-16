-- UHAS Fleet, Fuel and Driver Activity Tracking System
-- PostgreSQL 15+ Schema (Hosting-Agnostic, No PostGIS Dependency)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Organizational structure and users

CREATE TABLE IF NOT EXISTS departments (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(160) NOT NULL,
    org_type        VARCHAR(32) NOT NULL
                    CHECK (org_type IN ('unit', 'department', 'directorate', 'institute')),
    code            VARCHAR(32) UNIQUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    archived_at     TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_departments_active ON departments(org_type, name) WHERE archived_at IS NULL;

CREATE TABLE IF NOT EXISTS users (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    auth_user_id            TEXT UNIQUE,
    staff_id                VARCHAR(64) UNIQUE,
    phone_number            VARCHAR(32) UNIQUE,
    email                   VARCHAR(255) UNIQUE,
    full_name               VARCHAR(160) NOT NULL,
    gender                  VARCHAR(24) CHECK (gender IN ('male', 'female', 'other', 'prefer_not_to_say')),
    role                    VARCHAR(32) NOT NULL DEFAULT 'driver'
                            CHECK (role IN ('driver', 'fleet_officer', 'department_head', 'management_auditor', 'it_admin', 'supervisory_admin')),
    department_id           UUID REFERENCES departments(id),
    passport_photo_key      TEXT, -- Private S3/local object key for user passport photo
    password_hash           TEXT,
    must_change_password    BOOLEAN NOT NULL DEFAULT FALSE,
    failed_login_attempts   INTEGER NOT NULL DEFAULT 0,
    locked_until            TIMESTAMPTZ,
    is_disabled             BOOLEAN NOT NULL DEFAULT FALSE,
    account_status          VARCHAR(24) NOT NULL DEFAULT 'active'
                            CHECK (account_status IN ('active', 'on_leave', 'suspended')),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    archived_at             TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_users_department ON users(department_id) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role) WHERE archived_at IS NULL;

CREATE TABLE IF NOT EXISTS driver_profiles (
    user_id             UUID PRIMARY KEY REFERENCES users(id),
    license_number      VARCHAR(64) NOT NULL UNIQUE,
    license_class       VARCHAR(32) NOT NULL,
    license_expiry_date DATE NOT NULL,
    passport_photo_key  TEXT, -- Private S3/MinIO object key
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_driver_profiles_license_expiry ON driver_profiles(license_expiry_date);

CREATE TABLE IF NOT EXISTS sessions (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES users(id),
    refresh_token_hash  TEXT NOT NULL UNIQUE,
    device_label        VARCHAR(160),
    expires_at          TIMESTAMPTZ NOT NULL,
    revoked_at          TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_active ON sessions(user_id) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS push_subscriptions (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(id),
    endpoint    TEXT NOT NULL UNIQUE,
    p256dh      TEXT NOT NULL,
    auth        TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON push_subscriptions(user_id);

-- Fleet and named campus locations

CREATE TABLE IF NOT EXISTS vehicles (
    id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    registration_number         VARCHAR(32) NOT NULL UNIQUE,
    chassis_number              VARCHAR(64) NOT NULL UNIQUE,
    vehicle_type                VARCHAR(32) NOT NULL
                                CHECK (vehicle_type IN ('pickup_truck', 'suv', 'saloon_car', 'bus', 'van', 'other')),
    make                        VARCHAR(64) NOT NULL,
    model                       VARCHAR(64) NOT NULL,
    model_year                  SMALLINT NOT NULL CHECK (model_year >= 1980 AND model_year <= 2100),
    fuel_type                   VARCHAR(16) NOT NULL CHECK (fuel_type IN ('petrol', 'diesel')),
    tank_capacity_litres        NUMERIC(7,2) NOT NULL CHECK (tank_capacity_litres > 0),
    expected_km_per_litre_min   NUMERIC(6,2) CHECK (expected_km_per_litre_min > 0),
    expected_km_per_litre_max   NUMERIC(6,2),
    current_odometer_km         NUMERIC(10,1) NOT NULL DEFAULT 0 CHECK (current_odometer_km >= 0),
    odometer_status             VARCHAR(16) NOT NULL DEFAULT 'working'
                                CHECK (odometer_status IN ('working', 'faulty')),
    assigned_driver_id          UUID REFERENCES users(id),
    assigned_department_id      UUID REFERENCES departments(id),
    next_service_due_date       DATE,
    next_service_due_km         NUMERIC(10,1),
    insurance_expiry_date       DATE,
    roadworthiness_expiry_date  DATE,
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    archived_at                 TIMESTAMPTZ,
    CHECK (
        expected_km_per_litre_max IS NULL
        OR expected_km_per_litre_min IS NULL
        OR expected_km_per_litre_max >= expected_km_per_litre_min
    )
);

CREATE INDEX IF NOT EXISTS idx_vehicles_assigned_driver ON vehicles(assigned_driver_id) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_vehicles_assigned_dept ON vehicles(assigned_department_id) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_vehicles_service_due ON vehicles(next_service_due_date) WHERE archived_at IS NULL AND next_service_due_date IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_vehicles_service_due_km ON vehicles(next_service_due_km) WHERE archived_at IS NULL AND next_service_due_km IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_vehicles_insurance_expiry ON vehicles(insurance_expiry_date) WHERE archived_at IS NULL AND insurance_expiry_date IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_vehicles_roadworthy_expiry ON vehicles(roadworthiness_expiry_date) WHERE archived_at IS NULL AND roadworthiness_expiry_date IS NOT NULL;

CREATE TABLE IF NOT EXISTS uhas_locations (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(120) NOT NULL UNIQUE,
    category        VARCHAR(48) NOT NULL DEFAULT 'campus'
                    CHECK (category IN ('campus', 'academic_block', 'admin', 'hospital', 'workshop', 'fuel_station', 'other')),
    latitude        DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude       DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    radius_meters   INTEGER NOT NULL DEFAULT 150 CHECK (radius_meters > 0),
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    archived_at     TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_locations_active ON uhas_locations(category, name) WHERE is_active = TRUE AND archived_at IS NULL;

-- Daily activity: shifts, checklists, and trips

CREATE TABLE IF NOT EXISTS daily_shifts (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    idempotency_key         UUID NOT NULL UNIQUE,
    driver_id               UUID NOT NULL REFERENCES users(id),
    vehicle_id              UUID NOT NULL REFERENCES vehicles(id),
    -- Snapshot preserves historical department reports if driver/vehicle transfers later
    department_id_snapshot  UUID NOT NULL REFERENCES departments(id),
    work_date               DATE NOT NULL,
    opening_odometer_km     NUMERIC(10,1) NOT NULL CHECK (opening_odometer_km >= 0),
    closing_odometer_km     NUMERIC(10,1) CHECK (closing_odometer_km >= opening_odometer_km),
    status                  VARCHAR(24) NOT NULL DEFAULT 'open'
                            CHECK (status IN ('open', 'closed', 'flagged_unclosed')),
    -- Pre-trip 30s checklist: tyres, lights, oil, brakes, warning_lights, body_damage
    checklist_json          JSONB NOT NULL DEFAULT '{}'::jsonb,
    has_checklist_problem   BOOLEAN NOT NULL DEFAULT FALSE,
    condition_notes         TEXT,
    client_checked_in_at    TIMESTAMPTZ NOT NULL,
    client_checked_out_at   TIMESTAMPTZ,
    server_received_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    archived_at             TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_shifts_driver_date ON daily_shifts(driver_id, work_date DESC) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_shifts_vehicle_status ON daily_shifts(vehicle_id, status) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_shifts_dept_date ON daily_shifts(department_id_snapshot, work_date DESC) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_shifts_open_work_date ON daily_shifts(work_date, driver_id) WHERE status = 'open' AND archived_at IS NULL;

-- Prevent a driver or vehicle from holding two concurrent open shifts during offline sync races
CREATE UNIQUE INDEX IF NOT EXISTS uq_shifts_one_open_per_driver ON daily_shifts(driver_id) WHERE status = 'open' AND archived_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_shifts_one_open_per_vehicle ON daily_shifts(vehicle_id) WHERE status = 'open' AND archived_at IS NULL;

CREATE TABLE IF NOT EXISTS trips (
    id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    idempotency_key             UUID NOT NULL UNIQUE,
    shift_id                    UUID NOT NULL REFERENCES daily_shifts(id),
    driver_id                   UUID NOT NULL REFERENCES users(id),
    vehicle_id                  UUID NOT NULL REFERENCES vehicles(id),
    department_id_snapshot      UUID NOT NULL REFERENCES departments(id),
    purpose                     VARCHAR(64) NOT NULL,
    start_location_id           UUID REFERENCES uhas_locations(id),
    start_place_name            VARCHAR(160) NOT NULL,
    start_lat                   DOUBLE PRECISION,
    start_lng                   DOUBLE PRECISION,
    end_location_id             UUID REFERENCES uhas_locations(id),
    end_place_name              VARCHAR(160),
    end_lat                     DOUBLE PRECISION,
    end_lng                     DOUBLE PRECISION,
    start_odometer_km           NUMERIC(10,1) NOT NULL CHECK (start_odometer_km >= 0),
    end_odometer_km             NUMERIC(10,1) CHECK (end_odometer_km >= start_odometer_km),
    gps_checkpoint_distance_km  NUMERIC(9,2),
    gps_breadcrumb_distance_km  NUMERIC(9,2),
    official_distance_km        NUMERIC(9,2),
    passengers_summary          VARCHAR(255),
    notes                       TEXT,
    status                      VARCHAR(24) NOT NULL DEFAULT 'in_progress'
                                CHECK (status IN ('in_progress', 'completed', 'cancelled')),
    client_started_at           TIMESTAMPTZ NOT NULL,
    client_ended_at             TIMESTAMPTZ,
    server_received_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    archived_at                 TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_trips_shift ON trips(shift_id) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_trips_driver_started ON trips(driver_id, client_started_at DESC) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_trips_vehicle_started ON trips(vehicle_id, client_started_at DESC) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_trips_dept_started ON trips(department_id_snapshot, client_started_at DESC) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_trips_active_driver ON trips(driver_id) WHERE status = 'in_progress' AND archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_trips_completed_dept_time ON trips(department_id_snapshot, client_started_at DESC) WHERE status = 'completed' AND archived_at IS NULL;

-- Best-effort foreground GPS points; subject to retention purge (e.g. 12 months)
CREATE TABLE IF NOT EXISTS trip_breadcrumbs (
    id              BIGSERIAL PRIMARY KEY,
    trip_id         UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    latitude        DOUBLE PRECISION NOT NULL,
    longitude       DOUBLE PRECISION NOT NULL,
    accuracy_meters REAL,
    speed_mps       REAL,
    recorded_at     TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_breadcrumbs_trip_time ON trip_breadcrumbs(trip_id, recorded_at);
CREATE INDEX IF NOT EXISTS idx_breadcrumbs_retention ON trip_breadcrumbs(recorded_at);

CREATE TABLE IF NOT EXISTS driver_shift_logs (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shift_id                UUID REFERENCES daily_shifts(id),
    driver_id               UUID NOT NULL REFERENCES users(id),
    vehicle_id              UUID REFERENCES vehicles(id),
    department_id_snapshot  UUID NOT NULL REFERENCES departments(id),
    log_type                VARCHAR(40) NOT NULL CHECK (log_type IN (
                                'standby_waiting',
                                'handover',
                                'cleaning_prep',
                                'official_duty',
                                'breakdown',
                                'road_incident',
                                'other_activity'
                            )),
    severity                VARCHAR(16) NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'urgent')),
    title                   VARCHAR(160) NOT NULL,
    notes                   TEXT NOT NULL,
    location_name           VARCHAR(160),
    latitude                DOUBLE PRECISION,
    longitude               DOUBLE PRECISION,
    photo_key               TEXT,
    client_occurred_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    archived_at             TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_shift_logs_shift ON driver_shift_logs(shift_id, client_occurred_at DESC) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_shift_logs_driver ON driver_shift_logs(driver_id, client_occurred_at DESC) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_shift_logs_dept ON driver_shift_logs(department_id_snapshot, client_occurred_at DESC) WHERE archived_at IS NULL;

-- Fuel and maintenance records

CREATE TABLE IF NOT EXISTS fuel_entries (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    idempotency_key         UUID NOT NULL UNIQUE,
    driver_id               UUID NOT NULL REFERENCES users(id),
    vehicle_id              UUID NOT NULL REFERENCES vehicles(id),
    department_id_snapshot  UUID NOT NULL REFERENCES departments(id),
    original_quantity       NUMERIC(10,3) NOT NULL CHECK (original_quantity > 0),
    original_unit           VARCHAR(24) NOT NULL DEFAULT 'litres'
                            CHECK (original_unit IN ('litres', 'imperial_gallons', 'us_gallons')),
    litres_normalized       NUMERIC(10,3) NOT NULL CHECK (litres_normalized > 0),
    cost_per_litre          NUMERIC(10,2) NOT NULL CHECK (cost_per_litre >= 0),
    total_cost              NUMERIC(12,2) NOT NULL CHECK (total_cost >= 0),
    is_full_tank            BOOLEAN NOT NULL DEFAULT FALSE,
    fuel_station            VARCHAR(160) NOT NULL,
    receipt_or_coupon_no    VARCHAR(80),
    odometer_km             NUMERIC(10,1) NOT NULL CHECK (odometer_km >= 0),
    receipt_photo_key       TEXT, -- Private S3/MinIO object key
    approval_status         VARCHAR(24) NOT NULL DEFAULT 'submitted'
                            CHECK (approval_status IN ('submitted', 'approved', 'needs_correction', 'rejected')),
    reviewed_by             UUID REFERENCES users(id),
    reviewed_at             TIMESTAMPTZ,
    review_note             TEXT,
    -- Populated when is_full_tank = TRUE and a prior full-tank fill exists
    computed_km_per_litre   NUMERIC(7,2),
    client_occurred_at      TIMESTAMPTZ NOT NULL,
    server_received_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    archived_at             TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_fuel_vehicle_time ON fuel_entries(vehicle_id, client_occurred_at DESC) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_fuel_driver_time ON fuel_entries(driver_id, client_occurred_at DESC) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_fuel_status ON fuel_entries(approval_status) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_fuel_dept_time ON fuel_entries(department_id_snapshot, client_occurred_at DESC) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_fuel_approved_dept_time ON fuel_entries(department_id_snapshot, client_occurred_at DESC) WHERE approval_status = 'approved' AND archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_fuel_vehicle_full_tank_time ON fuel_entries(vehicle_id, client_occurred_at DESC)
    WHERE is_full_tank = TRUE AND approval_status IN ('submitted', 'approved') AND archived_at IS NULL;

CREATE TABLE IF NOT EXISTS maintenance_entries (
    id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    idempotency_key             UUID NOT NULL UNIQUE,
    vehicle_id                  UUID NOT NULL REFERENCES vehicles(id),
    reported_by_driver_id       UUID REFERENCES users(id),
    shift_id                    UUID REFERENCES daily_shifts(id),
    department_id_snapshot      UUID NOT NULL REFERENCES departments(id),
    work_type                   VARCHAR(48) NOT NULL
                                CHECK (work_type IN (
                                    'routine_service',
                                    'repair',
                                    'tyres',
                                    'battery',
                                    'car_wash',
                                    'tolls_parking',
                                    'lubricants_fluids',
                                    'spare_parts',
                                    'daily_expense',
                                    'driver_issue_report',
                                    'other'
                                )),
    description                 TEXT NOT NULL,
    parts_replaced              TEXT,
    workshop_name               VARCHAR(160),
    cost                        NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (cost >= 0),
    odometer_km                 NUMERIC(10,1) CHECK (odometer_km >= 0),
    receipt_photo_key           TEXT,
    next_service_due_date_set   DATE,
    next_service_due_km_set     NUMERIC(10,1),
    approval_status             VARCHAR(24) NOT NULL DEFAULT 'submitted'
                                CHECK (approval_status IN ('submitted', 'approved', 'needs_correction', 'rejected')),
    reviewed_by                 UUID REFERENCES users(id),
    reviewed_at                 TIMESTAMPTZ,
    review_note                 TEXT,
    client_occurred_at          TIMESTAMPTZ NOT NULL,
    server_received_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    archived_at                 TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_maint_vehicle_time ON maintenance_entries(vehicle_id, client_occurred_at DESC) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_maint_dept_time ON maintenance_entries(department_id_snapshot, client_occurred_at DESC) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_maint_driver_time ON maintenance_entries(reported_by_driver_id, client_occurred_at DESC)
    WHERE reported_by_driver_id IS NOT NULL AND archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_maint_status ON maintenance_entries(approval_status) WHERE archived_at IS NULL;

-- Anomalies, alerts, and append-only audit trail

CREATE TABLE IF NOT EXISTS anomaly_flags (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id          UUID NOT NULL REFERENCES vehicles(id),
    driver_id           UUID REFERENCES users(id),
    fuel_entry_id       UUID REFERENCES fuel_entries(id),
    trip_id             UUID REFERENCES trips(id),
    flag_type           VARCHAR(48) NOT NULL CHECK (flag_type IN (
                            'low_fuel_efficiency',
                            'rapid_repeat_fillup',
                            'fuel_without_trips',
                            'odometer_rollback',
                            'exceeds_tank_capacity',
                            'gps_odometer_mismatch',
                            'unclosed_shift'
                        )),
    severity            VARCHAR(16) NOT NULL DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high')),
    details_json        JSONB NOT NULL DEFAULT '{}'::jsonb,
    driver_explanation  TEXT,
    status              VARCHAR(24) NOT NULL DEFAULT 'open'
                        CHECK (status IN ('open', 'acknowledged', 'resolved', 'dismissed')),
    resolved_by         UUID REFERENCES users(id),
    resolved_at         TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_anomalies_status ON anomaly_flags(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_anomalies_vehicle ON anomaly_flags(vehicle_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_anomalies_driver ON anomaly_flags(driver_id, created_at DESC) WHERE driver_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_anomalies_fuel_entry ON anomaly_flags(fuel_entry_id) WHERE fuel_entry_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_anomalies_trip ON anomaly_flags(trip_id) WHERE trip_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS alerts (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    target_role         VARCHAR(32),
    target_user_id      UUID REFERENCES users(id),
    department_id       UUID REFERENCES departments(id),
    alert_type          VARCHAR(48) NOT NULL CHECK (alert_type IN (
                            'service_due',
                            'license_expiry',
                            'insurance_expiry',
                            'roadworthiness_expiry',
                            'unclosed_shift',
                            'checklist_problem',
                            'anomaly_raised',
                            'driver_incident'
                        )),
    title               VARCHAR(160) NOT NULL,
    message             TEXT NOT NULL,
    entity_type         VARCHAR(48) NOT NULL,
    entity_id           UUID NOT NULL,
    due_date            DATE,
    -- Prevents duplicate daily alerts for the same entity/due_date
    dedupe_key          VARCHAR(160) UNIQUE,
    is_read             BOOLEAN NOT NULL DEFAULT FALSE,
    sent_channels_json  JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_alerts_target_unread ON alerts(target_user_id, is_read, created_at DESC) WHERE target_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_alerts_role_unread ON alerts(target_role, is_read, created_at DESC) WHERE target_role IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_alerts_dept_unread ON alerts(department_id, is_read, created_at DESC) WHERE department_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS audit_logs (
    id          BIGSERIAL PRIMARY KEY,
    actor_id    UUID REFERENCES users(id),
    actor_role  VARCHAR(32),
    action      VARCHAR(48) NOT NULL, -- e.g. CREATE, UPDATE, ARCHIVE, APPROVE, REJECT, LOGIN, LOCK_USER
    entity_type VARCHAR(64) NOT NULL,
    entity_id   UUID,
    before_data JSONB,
    after_data  JSONB,
    ip_address  INET,
    user_agent  TEXT,
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity_type, entity_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_logs(actor_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_occurred ON audit_logs(occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_action_time ON audit_logs(action, occurred_at DESC);

-- Enforce append-only immutability on audit_logs at the database layer
CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'audit_logs is append-only and cannot be modified or deleted';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_logs_no_update ON audit_logs;
CREATE TRIGGER trg_audit_logs_no_update
    BEFORE UPDATE OR DELETE ON audit_logs
    FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();
