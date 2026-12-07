import { extractRutBody, normalizeHeader } from './tarjeteroParser';
import { Patient } from './types';

/**
 * Regla clínica-normativa PSCV:
 * ÚNICAMENTE la importación de tipo "Tarjetero Cardiovascular" está autorizada para
 * crear nuevos pacientes nominales bajo control en el sistema.
 * Cualquier otra planilla (Evaluación Pie Diabético, Laboratorio, Farmacia / FOFAR,
 * Atenciones longitudinales, Pacientes o futuras integraciones) solo puede enriquecer
 * o actualizar pacientes ya existentes en el Tarjetero.
 */
export const PATIENT_CREATING_IMPORT_TYPE = 'Tarjetero Cardiovascular' as const;

export function canImportCreatePatients(importType: string): boolean {
  return importType === PATIENT_CREATING_IMPORT_TYPE;
}

export function canImportReplaceCohort(importType: string): boolean {
  return importType === PATIENT_CREATING_IMPORT_TYPE;
}

export function findPatientByNominalIdentity(
  patients: Patient[],
  opts: {
    id?: string;
    rutBody?: string;
    pseudonymizedEhrId?: string;
    fullName?: string;
  }
): Patient | undefined {
  const id = String(opts.id || '').trim();
  if (id) {
    const byId = patients.find((p) => p.id === id);
    if (byId) return byId;
  }

  const pseudoEhr = String(opts.pseudonymizedEhrId || '').trim();
  if (pseudoEhr) {
    const byPseudo = patients.find((p) => p.externalEhrId === pseudoEhr);
    if (byPseudo) return byPseudo;
  }

  const rutBody = String(opts.rutBody || '').trim();
  if (rutBody) {
    const byRut = patients.find(
      (p) =>
        extractRutBody(p.rutMasked) === rutBody ||
        extractRutBody(p.externalEhrId) === rutBody
    );
    if (byRut) return byRut;
  }

  const fullName = String(opts.fullName || '').trim();
  if (fullName) {
    const normTarget = normalizeHeader(fullName);
    if (normTarget) {
      const byName = patients.find((p) => normalizeHeader(p.fullName) === normTarget);
      if (byName) return byName;
    }
  }

  return undefined;
}

export interface NominalPatientIndex {
  find: (opts: {
    id?: string;
    rutBody?: string;
    pseudonymizedEhrId?: string;
    fullName?: string;
  }) => Patient | undefined;
  add: (patient: Patient) => void;
}

/**
 * Índice O(1) para cruce nominal (RUT/pseudo-EHR/Nombre/ID), evitando búsquedas
 * lineales O(N²) durante importaciones masivas y previsualizaciones en el cliente.
 */
export function createNominalPatientIndex(patients: Patient[]): NominalPatientIndex {
  const byId = new Map<string, Patient>();
  const byPseudoEhr = new Map<string, Patient>();
  const byRutBody = new Map<string, Patient>();
  const byNormName = new Map<string, Patient>();

  const indexOne = (p: Patient) => {
    if (p.id && !byId.has(p.id)) byId.set(p.id, p);
    if (p.externalEhrId && !byPseudoEhr.has(p.externalEhrId)) {
      byPseudoEhr.set(p.externalEhrId, p);
    }
    const r1 = extractRutBody(p.rutMasked);
    if (r1 && !byRutBody.has(r1)) byRutBody.set(r1, p);
    const r2 = extractRutBody(p.externalEhrId);
    if (r2 && !byRutBody.has(r2)) byRutBody.set(r2, p);
    const norm = normalizeHeader(p.fullName);
    if (norm && !byNormName.has(norm)) byNormName.set(norm, p);
  };

  for (let i = 0; i < patients.length; i++) {
    indexOne(patients[i]);
  }

  return {
    add(patient: Patient) {
      indexOne(patient);
    },
    find(opts) {
      const id = String(opts.id || '').trim();
      if (id) {
        const hit = byId.get(id);
        if (hit) return hit;
      }

      const pseudoEhr = String(opts.pseudonymizedEhrId || '').trim();
      if (pseudoEhr) {
        const hit = byPseudoEhr.get(pseudoEhr);
        if (hit) return hit;
      }

      const rutBody = String(opts.rutBody || '').trim();
      if (rutBody) {
        const hit = byRutBody.get(rutBody);
        if (hit) return hit;
      }

      const fullName = String(opts.fullName || '').trim();
      if (fullName) {
        const normTarget = normalizeHeader(fullName);
        if (normTarget) {
          const hit = byNormName.get(normTarget);
          if (hit) return hit;
        }
      }

      return undefined;
    },
  };
}

