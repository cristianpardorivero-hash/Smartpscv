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
