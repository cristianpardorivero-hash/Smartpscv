import { Patient } from '../shared/types';

export function mapPatientToFhirBundle(patient: Patient) {
  const safeExternalEhrId =
    patient.externalEhrId && /^\d{7,8}(?:-[\dkK])?$/.test(patient.externalEhrId.trim())
      ? patient.rutMasked
      : patient.externalEhrId;

  const entries = [
    {
      resource: {
        resourceType: 'Patient',
        id: patient.id,
        meta: {
          profile: ['https://hl7chile.cl/fhir/ig/clcore/StructureDefinition/CorePacienteCl'],
          tag: patient.isSynthetic
            ? [{ code: 'synthetic-demo', display: 'Dato sintético demostrativo' }]
            : [{ code: 'institutional-clinical', display: 'Registro clínico institucional' }],
        },
        identifier: [
          { system: 'urn:pscv:internal-id', value: patient.id },
          { system: 'urn:sidra:ehr-id', value: safeExternalEhrId },
        ],
        name: [{ text: patient.fullName }],
        gender: patient.sex === 'Femenino' ? 'female' : 'male',
        birthDate: patient.birthDate,
      },
    },
    ...patient.diagnoses.map((dx) => ({
      resource: {
        resourceType: 'Condition',
        id: dx.id,
        clinicalStatus: { coding: [{ code: dx.isActive ? 'active' : 'inactive' }] },
        code: {
          coding: [{ system: 'http://hl7.org/fhir/sid/icd-10', code: dx.conditionCode, display: dx.conditionLabel }],
        },
        subject: { reference: `Patient/${patient.id}` },
        onsetDateTime: dx.diagnosedAt,
      },
    })),
    ...patient.labs.slice(-6).map((lab) => ({
      resource: {
        resourceType: 'Observation',
        id: lab.id,
        status: 'final',
        category: [{ coding: [{ code: 'laboratory', display: 'Laboratory' }] }],
        code: { text: lab.analyte },
        subject: { reference: `Patient/${patient.id}` },
        effectiveDateTime: lab.sampledAt,
        valueQuantity:
          lab.valueNumeric !== null
            ? { value: lab.valueNumeric, unit: lab.unit }
            : undefined,
      },
    })),
    ...patient.medications.map((med) => ({
      resource: {
        resourceType: 'MedicationRequest',
        id: med.id,
        status: med.endedAt ? 'completed' : 'active',
        intent: 'order',
        medicationCodeableConcept: { text: `${med.drugName} (${med.activeIngredient})` },
        subject: { reference: `Patient/${patient.id}` },
        dosageInstruction: [{ text: `${med.dose} ${med.frequency} (${med.route})` }],
      },
    })),
  ];

  return {
    resourceType: 'Bundle',
    type: 'collection',
    integrationStatus: 'Integración pendiente — Adaptador de preparación HL7 FHIR R4 / CL Core (sin conexión externa activa)',
    timestamp: new Date().toISOString(),
    entry: entries,
  };
}
