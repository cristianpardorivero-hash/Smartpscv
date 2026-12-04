-- PSCV Intelligence PRO — Tablas Operativas de Persistencia PostgreSQL (Runtime)
-- Base de datos sugerida: pscv
-- Ejecutar junto con 001_initial_schema.sql o dejar que el servidor las cree automáticamente al iniciar.

CREATE TABLE IF NOT EXISTS pscv_store_meta (
  key TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS pscv_patients (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL,
  sector_id TEXT,
  rut_masked TEXT NOT NULL,
  full_name TEXT NOT NULL,
  program_status TEXT NOT NULL,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pscv_patients_inst_sector
  ON pscv_patients (institution_id, sector_id);

CREATE INDEX IF NOT EXISTS idx_pscv_patients_rut_masked
  ON pscv_patients (rut_masked);

CREATE TABLE IF NOT EXISTS pscv_clinical_needs (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL,
  dedup_key TEXT NOT NULL,
  status TEXT NOT NULL,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pscv_needs_patient
  ON pscv_clinical_needs (patient_id);

CREATE TABLE IF NOT EXISTS pscv_appointments (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL,
  stage TEXT NOT NULL,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pscv_appointments_patient
  ON pscv_appointments (patient_id);

CREATE TABLE IF NOT EXISTS pscv_rescues (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL,
  status TEXT NOT NULL,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pscv_rescues_patient
  ON pscv_rescues (patient_id);

CREATE TABLE IF NOT EXISTS pscv_audit_log (
  sequence_number INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  prev_hash TEXT NOT NULL,
  entry_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  data JSONB NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pscv_audit_created_at
  ON pscv_audit_log (created_at DESC);
