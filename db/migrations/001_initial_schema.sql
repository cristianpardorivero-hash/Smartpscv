-- PSCV Intelligence PRO — Esquema Relacional PostgreSQL
-- Institución Inicial: Hospital de Curepto, Servicio de Salud Maule, Chile
-- Compatible con normativa chilena (Leyes 19.628, 21.719 y 20.584) y estándar HL7 FHIR

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE institutions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deis_code VARCHAR(20) NOT NULL UNIQUE,
  name VARCHAR(180) NOT NULL,
  type VARCHAR(60) NOT NULL, -- Hospital Comunitario, CESFAM, CECOSF, Posta Rural
  health_service VARCHAR(120) NOT NULL,
  commune VARCHAR(80) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE sectors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE RESTRICT,
  code VARCHAR(30) NOT NULL,
  name VARCHAR(120) NOT NULL,
  rurality VARCHAR(30) NOT NULL CHECK (rurality IN ('Urbano', 'Rural', 'Mixto')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (institution_id, code)
);

CREATE TABLE care_teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id),
  sector_id UUID REFERENCES sectors(id),
  name VARCHAR(120) NOT NULL,
  modality VARCHAR(30) NOT NULL CHECK (modality IN ('PSCV', 'ECICEP', 'Integrado'))
);

CREATE TABLE roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(50) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  description TEXT
);

CREATE TABLE permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  resource VARCHAR(80) NOT NULL,
  action VARCHAR(40) NOT NULL,
  UNIQUE (role_id, resource, action)
);

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id),
  role_id UUID NOT NULL REFERENCES roles(id),
  sector_id UUID REFERENCES sectors(id),
  full_name VARCHAR(160) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE patients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id),
  sector_id UUID REFERENCES sectors(id),
  external_ehr_id VARCHAR(64),
  rut_masked VARCHAR(20) NOT NULL,
  rut_hash VARCHAR(128) NOT NULL,
  full_name VARCHAR(180) NOT NULL,
  birth_date DATE NOT NULL,
  sex VARCHAR(20) NOT NULL CHECK (sex IN ('Femenino', 'Masculino', 'Intersexual', 'No informado')),
  rurality VARCHAR(20) NOT NULL CHECK (rurality IN ('Urbano', 'Rural')),
  phone_masked VARCHAR(30),
  address_locality VARCHAR(120),
  responsible_user_id UUID REFERENCES users(id),
  is_synthetic BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_patients_institution_sector ON patients(institution_id, sector_id);
CREATE INDEX idx_patients_rut_hash ON patients(rut_hash);

CREATE TABLE program_enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id),
  program VARCHAR(30) NOT NULL CHECK (program IN ('PSCV', 'ECICEP', 'Integrado')),
  status VARCHAR(30) NOT NULL CHECK (status IN ('Activo', 'Pasivo', 'Egresado', 'Fallecido', 'Trasladado')),
  enrolled_at DATE NOT NULL,
  status_changed_at DATE,
  status_change_reason TEXT,
  validated_by_user_id UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE diagnoses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id),
  condition_code VARCHAR(20) NOT NULL, -- CIE-10: I10, E11, E78, N18, I25, I63
  condition_label VARCHAR(120) NOT NULL,
  category VARCHAR(40) NOT NULL CHECK (category IN ('HTA', 'DM2', 'Dislipidemia', 'ERC', 'IAM', 'ACV', 'EAP', 'Obesidad', 'Otro')),
  diagnosed_at DATE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  source VARCHAR(60) NOT NULL
);

CREATE TABLE clinical_encounters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id),
  institution_id UUID NOT NULL REFERENCES institutions(id),
  encounter_date TIMESTAMPTZ NOT NULL,
  encounter_type VARCHAR(50) NOT NULL, -- Médico, Enfermería, Nutrición, Podología, ECICEP, Integral
  professional_name VARCHAR(160) NOT NULL,
  professional_role VARCHAR(60) NOT NULL,
  modality VARCHAR(40) NOT NULL,
  summary TEXT NOT NULL,
  source_system VARCHAR(80) NOT NULL,
  import_job_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_encounters_patient_date ON clinical_encounters(patient_id, encounter_date DESC);

CREATE TABLE vital_signs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id),
  encounter_id UUID REFERENCES clinical_encounters(id),
  measured_at TIMESTAMPTZ NOT NULL,
  pas INTEGER,
  pad INTEGER,
  measurement_method VARCHAR(40) DEFAULT 'Estándar consulta',
  weight_kg NUMERIC(5,2),
  height_cm NUMERIC(5,2),
  bmi NUMERIC(4,1),
  waist_cm NUMERIC(5,1),
  source VARCHAR(80) NOT NULL
);
CREATE INDEX idx_vitals_patient_date ON vital_signs(patient_id, measured_at DESC);

CREATE TABLE laboratory_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id),
  analyte VARCHAR(50) NOT NULL, -- HbA1c, Glicemia, LDL, ColesterolTotal, HDL, Trigliceridos, Creatinina, VFGe, RAC, Potasio
  value_numeric NUMERIC(10,3),
  unit VARCHAR(30) NOT NULL,
  sampled_at DATE NOT NULL,
  operational_status VARCHAR(40) NOT NULL,
  validity_status VARCHAR(40) NOT NULL,
  clinical_status VARCHAR(40) NOT NULL,
  source_lab VARCHAR(100) NOT NULL,
  import_job_id UUID
);
CREATE INDEX idx_labs_patient_analyte ON laboratory_results(patient_id, analyte, sampled_at DESC);

CREATE TABLE cardiovascular_risk_assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id),
  assessed_at DATE NOT NULL,
  recorded_risk VARCHAR(30) NOT NULL,
  recalculated_risk VARCHAR(30) NOT NULL,
  prevention_type VARCHAR(30) NOT NULL CHECK (prevention_type IN ('Primaria', 'Secundaria')),
  rule_version VARCHAR(40) NOT NULL,
  normative_source VARCHAR(180) NOT NULL,
  rationale TEXT NOT NULL,
  validation_status VARCHAR(40) NOT NULL,
  validated_by UUID REFERENCES users(id)
);

CREATE TABLE renal_assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id),
  assessed_at DATE NOT NULL,
  g_stage VARCHAR(10) NOT NULL CHECK (g_stage IN ('G1', 'G2', 'G3a', 'G3b', 'G4', 'G5', 'Sin dato')),
  a_stage VARCHAR(10) NOT NULL CHECK (a_stage IN ('A1', 'A2', 'A3', 'Sin dato')),
  confirmation_status VARCHAR(50) NOT NULL CHECK (confirmation_status IN ('Hallazgo renal', 'Sospecha de enfermedad renal', 'Enfermedad renal confirmada', 'Evaluación incompleta')),
  egfr_method VARCHAR(40) NOT NULL,
  normative_source VARCHAR(180) NOT NULL
);

CREATE TABLE foot_assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id),
  assessed_at DATE NOT NULL,
  ulcer_history BOOLEAN NOT NULL DEFAULT FALSE,
  amputation_history BOOLEAN NOT NULL DEFAULT FALSE,
  monofilament_left VARCHAR(30) NOT NULL,
  monofilament_right VARCHAR(30) NOT NULL,
  pulses_status VARCHAR(40) NOT NULL,
  deformities TEXT,
  skin_status VARCHAR(60) NOT NULL,
  risk_category VARCHAR(40) NOT NULL,
  lesions_json JSONB DEFAULT '[]'::jsonb,
  next_due_at DATE
);

CREATE TABLE retinal_screenings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id),
  status VARCHAR(50) NOT NULL,
  exam_type VARCHAR(80),
  exam_date DATE,
  result VARCHAR(80),
  retinopathy_grade VARCHAR(80),
  provider VARCHAR(120),
  next_due_at DATE,
  ges_status VARCHAR(50)
);

CREATE TABLE medications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id),
  drug_name VARCHAR(120) NOT NULL,
  active_ingredient VARCHAR(120) NOT NULL,
  dose VARCHAR(60) NOT NULL,
  frequency VARCHAR(60) NOT NULL,
  route VARCHAR(40) NOT NULL,
  started_at DATE NOT NULL,
  ended_at DATE,
  adherence VARCHAR(30) NOT NULL,
  intolerances TEXT,
  contraindications TEXT,
  responsible_name VARCHAR(140)
);

CREATE TABLE medication_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id),
  reviewed_at TIMESTAMPTZ NOT NULL,
  reviewer_name VARCHAR(140) NOT NULL,
  findings TEXT NOT NULL,
  action_taken TEXT NOT NULL
);

CREATE TABLE ecicep_assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id),
  stratum VARCHAR(10) NOT NULL CHECK (stratum IN ('G0', 'G1', 'G2', 'G3')),
  chronic_conditions_count INTEGER NOT NULL,
  dependency_level VARCHAR(40) NOT NULL,
  rural_access_barriers TEXT,
  support_network TEXT,
  case_manager_name VARCHAR(140),
  assessed_at DATE NOT NULL
);

CREATE TABLE care_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id),
  status VARCHAR(40) NOT NULL,
  identified_needs TEXT NOT NULL,
  patient_preferences TEXT,
  started_at DATE NOT NULL,
  evaluation_date DATE
);

CREATE TABLE care_plan_objectives (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  care_plan_id UUID NOT NULL REFERENCES care_plans(id) ON DELETE CASCADE,
  objective_text TEXT NOT NULL,
  intervention TEXT NOT NULL,
  responsible_name VARCHAR(140) NOT NULL,
  target_date DATE NOT NULL,
  compliance_status VARCHAR(40) NOT NULL
);

CREATE TABLE clinical_needs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id),
  need_type VARCHAR(80) NOT NULL,
  reason TEXT NOT NULL,
  priority VARCHAR(50) NOT NULL,
  rule_code VARCHAR(50) NOT NULL,
  detected_at DATE NOT NULL,
  recommended_eval_at DATE NOT NULL,
  responsible_name VARCHAR(140),
  status VARCHAR(40) NOT NULL,
  outcome TEXT
);

CREATE TABLE alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id),
  clinical_need_id UUID REFERENCES clinical_needs(id),
  dedup_key VARCHAR(120) NOT NULL UNIQUE,
  severity VARCHAR(30) NOT NULL,
  status VARCHAR(30) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id),
  institution_id UUID NOT NULL REFERENCES institutions(id),
  stage VARCHAR(50) NOT NULL,
  scheduled_at TIMESTAMPTZ,
  suggested_at DATE,
  professional_name VARCHAR(140),
  appointment_type VARCHAR(80) NOT NULL,
  sector_name VARCHAR(80) NOT NULL,
  notes TEXT
);

CREATE TABLE rescue_processes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id),
  missed_date DATE NOT NULL,
  expected_date DATE NOT NULL,
  status VARCHAR(50) NOT NULL,
  reason_category VARCHAR(80),
  access_barriers TEXT,
  responsible_name VARCHAR(140) NOT NULL,
  recovered_at DATE
);

CREATE TABLE contact_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rescue_process_id UUID NOT NULL REFERENCES rescue_processes(id) ON DELETE CASCADE,
  attempted_at TIMESTAMPTZ NOT NULL,
  modality VARCHAR(60) NOT NULL,
  outcome VARCHAR(80) NOT NULL,
  notes TEXT,
  performed_by VARCHAR(140) NOT NULL
);

CREATE TABLE referrals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id),
  specialty VARCHAR(100) NOT NULL,
  destination VARCHAR(160) NOT NULL,
  reason TEXT NOT NULL,
  priority VARCHAR(40) NOT NULL,
  status VARCHAR(50) NOT NULL,
  requested_at DATE NOT NULL,
  resolved_at DATE
);

CREATE TABLE ges_tracking (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id),
  problem_name VARCHAR(140) NOT NULL,
  guarantee_type VARCHAR(60) NOT NULL,
  status VARCHAR(50) NOT NULL,
  notified_at DATE NOT NULL,
  deadline_at DATE NOT NULL
);

CREATE TABLE cohorts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id),
  name VARCHAR(140) NOT NULL,
  description TEXT,
  mode VARCHAR(30) NOT NULL CHECK (mode IN ('Dinámica', 'Histórica')),
  logic_operator VARCHAR(5) NOT NULL CHECK (logic_operator IN ('AND', 'OR')),
  criteria_json JSONB NOT NULL,
  created_by VARCHAR(140) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE interventions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cohort_id UUID REFERENCES cohorts(id),
  name VARCHAR(140) NOT NULL,
  responsible_name VARCHAR(140) NOT NULL,
  started_at DATE NOT NULL,
  target_end_at DATE,
  status VARCHAR(40) NOT NULL
);

CREATE TABLE intervention_outcomes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  intervention_id UUID NOT NULL REFERENCES interventions(id) ON DELETE CASCADE,
  measured_at DATE NOT NULL,
  metric_name VARCHAR(100) NOT NULL,
  baseline_value NUMERIC(8,2),
  post_value NUMERIC(8,2),
  summary TEXT
);

CREATE TABLE institutional_targets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id),
  indicator_code VARCHAR(50) NOT NULL,
  indicator_name VARCHAR(160) NOT NULL,
  target_percent NUMERIC(5,2) NOT NULL,
  period_year INTEGER NOT NULL,
  normative_source VARCHAR(160) NOT NULL
);

CREATE TABLE normative_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(220) NOT NULL,
  issuer VARCHAR(120) NOT NULL,
  doc_type VARCHAR(80) NOT NULL,
  year INTEGER NOT NULL,
  version VARCHAR(40) NOT NULL,
  published_at DATE,
  effective_from DATE,
  official_url TEXT,
  related_modules TEXT[] DEFAULT '{}',
  review_status VARCHAR(50) NOT NULL,
  validator_name VARCHAR(140)
);

CREATE TABLE clinical_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(50) NOT NULL UNIQUE,
  name VARCHAR(160) NOT NULL,
  description TEXT NOT NULL,
  rule_type VARCHAR(40) NOT NULL CHECK (rule_type IN ('Clínica', 'Estadística', 'Institucional')),
  document_id UUID REFERENCES normative_documents(id),
  section_ref VARCHAR(120),
  status VARCHAR(40) NOT NULL,
  priority VARCHAR(50) NOT NULL,
  action_suggested TEXT NOT NULL,
  validator_name VARCHAR(140)
);

CREATE TABLE statistical_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(50) NOT NULL UNIQUE,
  name VARCHAR(160) NOT NULL,
  rem_series VARCHAR(30) NOT NULL,
  validity_months INTEGER NOT NULL,
  denominator_rule TEXT NOT NULL,
  numerator_rule TEXT NOT NULL,
  status VARCHAR(40) NOT NULL,
  validator_name VARCHAR(140)
);

CREATE TABLE rule_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_code VARCHAR(50) NOT NULL,
  version VARCHAR(30) NOT NULL,
  effective_from DATE NOT NULL,
  conditions_json JSONB NOT NULL,
  created_by VARCHAR(140) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE import_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id),
  filename VARCHAR(220) NOT NULL,
  import_type VARCHAR(60) NOT NULL,
  total_rows INTEGER NOT NULL,
  inserted_count INTEGER NOT NULL,
  updated_count INTEGER NOT NULL,
  error_count INTEGER NOT NULL,
  status VARCHAR(40) NOT NULL,
  executed_by VARCHAR(140) NOT NULL,
  executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE data_quality_issues (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES patients(id),
  issue_type VARCHAR(80) NOT NULL,
  severity VARCHAR(30) NOT NULL,
  description TEXT NOT NULL,
  status VARCHAR(40) NOT NULL,
  observation TEXT,
  resolved_by VARCHAR(140),
  detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE rem_definitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  year INTEGER NOT NULL,
  version VARCHAR(40) NOT NULL,
  series VARCHAR(20) NOT NULL,
  section_code VARCHAR(40) NOT NULL,
  section_name VARCHAR(160) NOT NULL,
  validation_status VARCHAR(50) NOT NULL
);

CREATE TABLE rem_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id),
  year INTEGER NOT NULL,
  cut_date DATE NOT NULL,
  version VARCHAR(40) NOT NULL,
  status VARCHAR(40) NOT NULL,
  payload_json JSONB NOT NULL,
  validated_by VARCHAR(140),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id),
  target_role VARCHAR(60),
  title VARCHAR(160) NOT NULL,
  message TEXT NOT NULL,
  severity VARCHAR(30) NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id VARCHAR(80) NOT NULL,
  user_name VARCHAR(140) NOT NULL,
  user_role VARCHAR(60) NOT NULL,
  action_type VARCHAR(80) NOT NULL,
  entity_type VARCHAR(80) NOT NULL,
  entity_id VARCHAR(100),
  previous_state JSONB,
  new_state JSONB,
  reason TEXT,
  operation_id UUID NOT NULL DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_audit_created_at ON audit_logs(created_at DESC);
