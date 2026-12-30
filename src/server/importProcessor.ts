import crypto from 'crypto';
import {
  canImportCreatePatients,
  canImportReplaceCohort,
  createNominalPatientIndex,
} from '../shared/importPolicy';
import { canAccessInstitution, canAccessPatient, hasNetworkScope } from '../shared/accessScope';
import {
  addDaysIso,
  auditPatientDataQuality,
  computeCkdEpi2021,
  computeExamValidity,
  evaluateLabClinicalStatus,
} from '../shared/rulesEngine';
import { filterMinimizedRawFields } from '../shared/security';
import {
  computeAgeAtDate,
  deriveBirthDateFromAgeDays,
  hasReliableBirthDate,
  isValidIsoDate,
} from '../shared/birthDate';
import {
  extractRutBody,
  normalizeHeader,
  ParsedEnfermeriaRecord,
  ParsedPieDiabeticoRecord,
  ParsedPodologiaRecord,
  ParsedTarjeteroRecord,
  parseFlexibleClinicalDate,
} from '../shared/tarjeteroParser';
import {
  ClinicalEncounter,
  DiagnosisCategory,
  ImportJob,
  LaboratoryResult,
  Medication,
  Patient,
  UserAccount,
} from '../shared/types';
import { DatabaseState } from './seedCurepto';
import { computePseudonymizedEhrId } from './cryptoStore';

export class ImportPolicyError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'ImportPolicyError';
    this.statusCode = statusCode;
  }
}

export interface ExecuteNominalImportParams {
  state: DatabaseState;
  filename: string;
  importType: ImportJob['importType'];
  rows: Record<string, any>[];
  institutionId: string;
  templateName?: string;
  replaceSynthetic?: boolean;
  activeUser: UserAccount;
  recomputePatientAndNeeds: (patient: Patient) => void;
  recomputePatientsBatchAndNeeds?: (patients: Patient[]) => void;
}

export interface ExecuteNominalImportResult {
  job: ImportJob;
  minimizationSummary: {
    active: boolean;
    omittedSensitiveColumns: string[];
  };
  omittedNotInTarjeteroCount: number;
  omittedNotInTarjeteroSamples: string[];
  skippedBlockedCount: number;
}

export function executeNominalImport({
  state,
  filename,
  importType,
  rows,
  institutionId,
  templateName,
  replaceSynthetic,
  activeUser,
  recomputePatientAndNeeds,
  recomputePatientsBatchAndNeeds,
}: ExecuteNominalImportParams): ExecuteNominalImportResult {
  if (replaceSynthetic && !canImportReplaceCohort(importType)) {
    throw new ImportPolicyError(
      'Solo la importación de Tarjetero Cardiovascular puede reemplazar la población demostrativa actual.',
      400
    );
  }

  const jobId = `imp-${crypto.randomUUID().slice(0, 8)}`;
  let insertedCount = 0;
  let updatedCount = 0;
  let errorCount = 0;
  let omittedNotInTarjeteroCount = 0;
  let skippedBlockedCount = 0;
  const omittedNotInTarjeteroSamplesSet = new Set<string>();
  const omittedSensitiveColsSet = new Set<string>();
  if (!state.pseudonymSalt) {
    state.pseudonymSalt = crypto.randomBytes(32).toString('hex');
  }
  const toPseudoEhr = (rutBody?: string) =>
    rutBody ? computePseudonymizedEhrId(rutBody, state.pseudonymSalt as string) : '';

  const targetInstId =
    institutionId && institutionId !== 'ALL' ? institutionId : activeUser.institutionId || 'inst-curepto';

  if (
    !canAccessInstitution(
      activeUser,
      institutionId === 'ALL' ? (hasNetworkScope(activeUser) ? targetInstId : 'ALL') : targetInstId
    )
  ) {
    throw new ImportPolicyError(
      'Su perfil no está autorizado para ejecutar importaciones en otro establecimiento.',
      403
    );
  }

  const recordOmittedNotInTarjetero = (rutLabel?: string, nameLabel?: string) => {
    omittedNotInTarjeteroCount++;
    if (omittedNotInTarjeteroSamplesSet.size < 25) {
      const cleanedRut = String(rutLabel || '').replace(/\./g, '').trim();
      const rutPart =
        cleanedRut.length >= 4
          ? `***${cleanedRut.slice(-4)}`
          : cleanedRut.length > 0
          ? '***'
          : 'Sin RUT';
      const initials = String(nameLabel || '')
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 4)
        .map((part) => `${part[0].toUpperCase()}.`)
        .join(' ');
      const namePart = initials || 'Sin nombre';
      omittedNotInTarjeteroSamplesSet.add(`${rutPart} · ${namePart}`);
    }
  };

  if (canImportReplaceCohort(importType) && replaceSynthetic) {
    const canReplaceAll = hasNetworkScope(activeUser);
    const removedIds = new Set(
      state.patients
        .filter((p) => p.isSynthetic && (canReplaceAll || p.institutionId === targetInstId))
        .map((p) => p.id)
    );
    state.patients = state.patients.filter((p) => !removedIds.has(p.id));
    state.clinicalNeeds = state.clinicalNeeds.filter((n) => !removedIds.has(n.patientId));
    state.appointments = state.appointments.filter((a) => !removedIds.has(a.patientId));
    state.rescues = state.rescues.filter((r) => !removedIds.has(r.patientId));
  }

  const accessiblePatients = state.patients.filter((p) => canAccessPatient(activeUser, p));
  const patientIndex = createNominalPatientIndex(accessiblePatients);
  const touchedPatients = new Set<Patient>();
  const touchedPatientsWithAudit = new Set<Patient>();

  const openDqKeys = new Set<string>();
  const openDqTypeKeys = new Set<string>();
  for (const dq of state.dataQualityIssues) {
    if (dq.status !== 'Resuelto') {
      openDqKeys.add(`${dq.patientId}|${dq.issueType}|${dq.description}`);
      openDqTypeKeys.add(`${dq.patientId}|${dq.issueType}`);
    }
  }

  const pushUniqueOpenDq = (
    patient: Patient,
    issueType: DatabaseState['dataQualityIssues'][number]['issueType'],
    severity: DatabaseState['dataQualityIssues'][number]['severity'],
    description: string,
    observation: string,
    matchByTypeOnly = false
  ) => {
    const typeKey = `${patient.id}|${issueType}`;
    const fullKey = `${typeKey}|${description}`;
    if (matchByTypeOnly ? openDqTypeKeys.has(typeKey) : openDqKeys.has(fullKey)) {
      return;
    }
    openDqTypeKeys.add(typeKey);
    openDqKeys.add(fullKey);
    state.dataQualityIssues.unshift({
      id: `dq-${crypto.randomUUID().slice(0, 8)}`,
      patientId: patient.id,
      patientName: patient.fullName,
      issueType,
      severity,
      description,
      status: 'Abierto',
      observation,
      detectedAt: state.defaultCutDate,
    });
  };

  const buildSectorLookup = (instId: string) => {
    const map = new Map<string, (typeof state.sectors)[number]>();
    for (const s of state.sectors) {
      if (s.institutionId === instId) {
        map.set(normalizeHeader(s.name), s);
      }
    }
    return map;
  };

  // P2: Enforce Ley 21.719 minimization policy on raw captured Excel columns
  const minimizeSensitive = state.privacyPolicy?.minimizeSensitiveExcelColumns ?? true;
  const mergeCapturedColumns = (
    patient: Patient,
    rawFields: Record<string, string | number | null> | undefined,
    sourceFile: string,
    updatedAt: string
  ) => {
    const { keptFields, omittedSensitiveColumns } = filterMinimizedRawFields(rawFields, minimizeSensitive);
    omittedSensitiveColumns.forEach((c) => omittedSensitiveColsSet.add(c));
    patient.capturedColumns = patient.capturedColumns || {};
    for (const [existingCol, meta] of Object.entries(patient.capturedColumns)) {
      if (meta?.sourceFile === sourceFile && !(existingCol in keptFields)) {
        delete patient.capturedColumns[existingCol];
      }
    }
    for (const [col, val] of Object.entries(keptFields)) {
      patient.capturedColumns[col] = {
        value: val,
        sourceFile,
        updatedAt,
      };
    }
  };

  const recordAutomaticDqAudits = (patient: Patient, sourceFile: string) => {
    const audits = auditPatientDataQuality(patient);
    for (const audit of audits) {
      pushUniqueOpenDq(
        patient,
        audit.issueType,
        audit.severity,
        audit.description,
        `Auditoría normativa automática (${sourceFile})`,
        false
      );
    }
  };

  if (canImportCreatePatients(importType)) {
    // ÚNICA vía autorizada para crear pacientes nominales bajo control: Tarjetero Cardiovascular
    const sectorLookup = buildSectorLookup(targetInstId);

    for (const raw of rows) {
      const rec = raw as ParsedTarjeteroRecord;
      if (!rec || !rec.valid || !rec.fullName) {
        errorCount++;
        continue;
      }

      const pseudoEhrId = toPseudoEhr(rec.rutBody);
      let patient = patientIndex.find({
        rutBody: rec.rutBody,
        pseudonymizedEhrId: pseudoEhrId,
        fullName: rec.fullName,
      });

      const matchedSector = rec.sectorName ? sectorLookup.get(normalizeHeader(rec.sectorName)) : undefined;

      if (!patient) {
        const newId = `pat-${crypto.randomUUID().slice(0, 8)}`;
        const rawAge = rec.age ?? 60;
        const birthYear = Math.max(1920, Number(state.defaultCutDate.slice(0, 4)) - rawAge);
        const derivedFromDays =
          rec.derivedBirthDate ||
          deriveBirthDateFromAgeDays(rec.attentionDate, rec.ageDays, rec.age);
        const resolvedBirthDate = isValidIsoDate(derivedFromDays)
          ? derivedFromDays
          : `${birthYear}-06-15`;
        const resolvedBirthDateSource = isValidIsoDate(derivedFromDays)
          ? 'exact_days'
          : 'estimated';
        const age =
          resolvedBirthDateSource === 'exact_days'
            ? computeAgeAtDate(resolvedBirthDate, state.defaultCutDate, rawAge)
            : rawAge;
        const diagnoses = rec.diagnoses.map((cat: DiagnosisCategory, idx: number) => ({
          id: `dx-${crypto.randomUUID().slice(0, 8)}`,
          conditionCode: rec.cie10Codes[idx] || cat,
          conditionLabel: cat,
          category: cat,
          diagnosedAt: rec.controlDate || rec.attentionDate || state.defaultCutDate,
          isActive: true,
          source: `Tarjetero (${filename})`,
        }));

        const hasFootSignal =
          rec.footFlags.activeUlcer ||
          rec.footFlags.amputation ||
          rec.footFlags.neuropathy ||
          rec.footFlags.padPulses;

        patient = {
          id: newId,
          institutionId: targetInstId,
          sectorId: matchedSector?.id || '',
          sectorName: matchedSector?.name || rec.sectorName || 'Sin sector',
          externalEhrId: pseudoEhrId || `TARJ-${newId}`,
          rutMasked: rec.rutMasked,
          fullName: rec.fullName,
          birthDate: resolvedBirthDate,
          birthDateSource: resolvedBirthDateSource,
          age,
          sex: rec.sex === 'Masculino' ? 'Masculino' : 'Femenino',
          rurality: matchedSector?.rurality === 'Rural' ? 'Rural' : 'Urbano',
          addressLocality: rec.establecimiento || 'Hospital de Curepto',
          phoneMasked: 'Sin teléfono registrado',
          program: rec.ecicepStratum ? 'Integrado' : 'PSCV',
          programStatus: 'Activo',
          enrolledAt: rec.attentionDate || state.defaultCutDate,
          responsibleUserId: activeUser.id,
          responsibleName: rec.professionalName || activeUser.fullName,
          lastContactAt: rec.controlDate || rec.attentionDate || state.defaultCutDate,
          nextControlAt: null,
          isSynthetic: false,
          diagnoses,
          vitals: [],
          labs: [],
          encounters: [],
          cvRisk: {
            id: `rcv-${crypto.randomUUID().slice(0, 8)}`,
            assessedAt: rec.controlDate || state.defaultCutDate,
            recordedRisk: rec.cvRisk || 'No evaluable',
            recalculatedRisk: rec.cvRisk || 'No evaluable',
            preventionType:
              rec.complications.iam ||
              rec.complications.acv ||
              rec.complications.icc ||
              rec.footFlags.padPulses ||
              rec.complications.atherosclerotic ||
              rec.complications.aortic ||
              rec.complications.carotid
                ? 'Secundaria'
                : 'Primaria',
            ruleVersion: 'PSCV-OT-2017',
            normativeSource: `Tarjetero Cardiovascular (${filename})`,
            factorsConsidered: [
              ...(rec.riskFactors.tabaquismo ? ['Tabaquismo'] : []),
              ...(rec.riskFactors.sedentarismo ? ['Sedentarismo'] : []),
              ...rec.diagnoses,
            ],
            missingData: rec.cvRisk ? [] : ['Riesgo Cardiovascular no informado en Tarjetero'],
            validationStatus: rec.cvRisk ? 'Validado' : 'Pendiente de validación',
            validatedBy: rec.cvRisk ? rec.professionalName || activeUser.fullName : null,
          },
          cvRiskHistory: [],
          renal: {
            id: `ren-${crypto.randomUUID().slice(0, 8)}`,
            assessedAt: rec.controlDate || state.defaultCutDate,
            gStage: 'Sin dato',
            aStage: 'Sin dato',
            confirmationStatus: 'Evaluación incompleta',
            egfrMethod: 'CKD-EPI 2021',
            normativeSource: 'Vía Clínica ERC MINSAL',
            persistencyChecked: false,
          },
          foot: hasFootSignal
            ? {
                id: `foot-${newId}`,
                assessedAt: rec.controlDate || state.defaultCutDate,
                ulcerHistory: rec.footFlags.activeUlcer,
                amputationHistory: rec.footFlags.amputation,
                monofilamentLeft: rec.footFlags.neuropathy ? 'Disminuido' : 'Normal',
                monofilamentRight: rec.footFlags.neuropathy ? 'Disminuido' : 'Normal',
                pulsesStatus: rec.footFlags.padPulses ? 'Disminuidos' : 'Presentes bilaterales',
                deformities: rec.footFlags.amputationType || 'Sin deformidades registradas',
                skinStatus: rec.footFlags.activeUlcer ? 'Lesión activa' : 'Íntegra',
                riskCategory:
                  rec.footFlags.activeUlcer || rec.footFlags.amputation
                    ? 'Máximo / Pie ulcerado'
                    : rec.footFlags.neuropathy || rec.footFlags.padPulses
                    ? 'Alto'
                    : 'Bajo',
                lesions: [],
                podologyDate: rec.controlDate || state.defaultCutDate,
                nextDueAt: null,
              }
            : null,
          retinal: rec.retinalStatus
            ? {
                id: `ret-${newId}`,
                status: rec.retinalStatus,
                examType: 'Fondo de ojo oftalmológico',
                examDate: rec.retinalStatus === 'Resultado informado' ? rec.controlDate : null,
                result: rec.complications.retinopathy
                  ? 'Retinopatía diabética consignada en Tarjetero'
                  : rec.retinalValidityRaw || 'Registrado en Tarjetero',
                retinopathyGrade: rec.complications.retinopathy ? 'Presente' : 'Sin retinopatía descrita',
                provider: 'Hospital de Curepto / UAPO',
                nextDueAt: null,
                gesStatus: rec.retinalStatus === 'Resultado informado' ? 'Vigente' : 'Próxima a vencer',
              }
            : null,
          medications: [],
          ecicep: {
            id: `eci-${newId}`,
            stratum: rec.ecicepStratum || 'G1',
            chronicConditionsCount: Math.max(1, diagnoses.length),
            dependencyLevel: 'Autovalente',
            ruralAccessBarriers: '',
            supportNetwork: rec.prevision ? `${rec.prevision} ${rec.fonasaClass}`.trim() : 'FONASA',
            caseManagerName: rec.professionalName || activeUser.fullName,
            assessedAt: rec.controlDate || state.defaultCutDate,
            integratedCareActive: rec.ecicepStratum === 'G2' || rec.ecicepStratum === 'G3',
            carePlan: null,
          },
          referrals: [],
          ges: [],
          htaCompensated: 'No aplica',
          dm2Compensated: 'No aplica',
          ldlCompensated: 'No aplica',
          multifactorialControlled: false,
          ecgLastAt: rec.ecgDate,
          holterLastAt: rec.holterDate,
          smoking: rec.riskFactors.tabaquismo || undefined,
          sedentary: rec.riskFactors.sedentarismo || undefined,
          venousUlcerActive: rec.footFlags.venousUlcer || undefined,
          isType1Diabetes: rec.isType1Diabetes || undefined,
          amputationType: rec.footFlags.amputationType || undefined,
          lastAttentionType: rec.attentionType || undefined,
          isMissedFollowUp: false,
          daysSinceLastControl: 0,
        };

        patient.cvRiskHistory = [patient.cvRisk];
        state.patients.unshift(patient);
        accessiblePatients.unshift(patient);
        patientIndex.add(patient);
        insertedCount++;
      } else {
        if (patient.processingBlocked) {
          skippedBlockedCount++;
          continue;
        }
        // Multi-Excel non-destructive merge into existing patient
        if (!hasReliableBirthDate(patient)) {
          const derivedFromDays =
            rec.derivedBirthDate ||
            deriveBirthDateFromAgeDays(rec.attentionDate, rec.ageDays, rec.age);
          if (isValidIsoDate(derivedFromDays)) {
            patient.birthDate = derivedFromDays;
            patient.birthDateSource = 'exact_days';
            patient.age = computeAgeAtDate(derivedFromDays, state.defaultCutDate, patient.age);
          }
        }
        if (rec.sectorName && rec.sectorName !== 'Sin sector' && patient.sectorName === 'Sin sector') {
          patient.sectorId = matchedSector?.id || patient.sectorId;
          patient.sectorName = matchedSector?.name || rec.sectorName;
        }
        if (rec.ecicepStratum) {
          patient.ecicep.stratum = rec.ecicepStratum;
          patient.ecicep.integratedCareActive = rec.ecicepStratum === 'G2' || rec.ecicepStratum === 'G3';
        }
        if (rec.cvRisk && patient.cvRisk.recordedRisk === 'No evaluable') {
          patient.cvRisk.recordedRisk = rec.cvRisk;
          patient.cvRisk.validationStatus = 'Validado';
        }
        if (rec.ecgDate && (!patient.ecgLastAt || rec.ecgDate > patient.ecgLastAt)) {
          patient.ecgLastAt = rec.ecgDate;
        }
        if (rec.holterDate && (!patient.holterLastAt || rec.holterDate > patient.holterLastAt)) {
          patient.holterLastAt = rec.holterDate;
        }
        if (rec.riskFactors.tabaquismo) patient.smoking = true;
        if (rec.riskFactors.sedentarismo) patient.sedentary = true;
        if (rec.footFlags.venousUlcer) patient.venousUlcerActive = true;
        if (rec.isType1Diabetes) patient.isType1Diabetes = true;
        if (rec.footFlags.amputationType) patient.amputationType = rec.footFlags.amputationType;
        if (rec.attentionType) patient.lastAttentionType = rec.attentionType;
        if (rec.retinalStatus && !patient.retinal) {
          patient.retinal = {
            id: `ret-${patient.id}`,
            status: rec.retinalStatus,
            examType: 'Fondo de ojo oftalmológico',
            examDate: rec.retinalStatus === 'Resultado informado' ? rec.controlDate : null,
            result: rec.retinalValidityRaw || 'Registrado en Tarjetero',
            retinopathyGrade: rec.complications.retinopathy ? 'Presente' : 'Sin retinopatía descrita',
            provider: 'Hospital de Curepto / UAPO',
            nextDueAt: null,
            gesStatus: rec.retinalStatus === 'Resultado informado' ? 'Vigente' : 'Próxima a vencer',
          };
        }
        for (const cat of rec.diagnoses) {
          if (!patient.diagnoses.some((d) => d.category === cat && d.isActive)) {
            patient.diagnoses.push({
              id: `dx-${crypto.randomUUID().slice(0, 8)}`,
              conditionCode: cat,
              conditionLabel: cat,
              category: cat,
              diagnosedAt: rec.controlDate || state.defaultCutDate,
              isActive: true,
              source: `Tarjetero (${filename})`,
            });
          }
        }
        if (rec.controlDate > patient.lastContactAt) {
          patient.lastContactAt = rec.controlDate;
        }
        updatedCount++;
      }

      if (rec.vitals) {
        const dupVital = patient.vitals.some(
          (v) =>
            v.measuredAt.slice(0, 10) === rec.vitals!.measuredAt.slice(0, 10) &&
            v.pas === rec.vitals!.pas &&
            v.pad === rec.vitals!.pad
        );
        if (!dupVital) {
          patient.vitals.unshift({
            id: `vit-${crypto.randomUUID().slice(0, 8)}`,
            measuredAt: rec.vitals.measuredAt,
            pas: rec.vitals.pas,
            pad: rec.vitals.pad,
            method: 'Estándar consulta',
            weightKg: rec.vitals.weightKg,
            heightCm: rec.vitals.heightCm,
            bmi: rec.vitals.bmi,
            waistCm: rec.vitals.waistCm,
            source: `Tarjetero (${filename})`,
          });
        }
      }

      for (const lab of rec.labs) {
        const dupLab = patient.labs.some(
          (l) =>
            l.analyte === lab.analyte &&
            l.sampledAt.slice(0, 10) === lab.sampledAt.slice(0, 10) &&
            l.valueNumeric === lab.valueNumeric
        );
        if (!dupLab) {
          patient.labs.unshift({
            id: `lab-${crypto.randomUUID().slice(0, 8)}`,
            analyte: lab.analyte,
            valueNumeric: lab.valueNumeric,
            unit: lab.unit,
            sampledAt: lab.sampledAt,
            operationalStatus: 'Resultado disponible',
            validityStatus: computeExamValidity(lab.sampledAt, state.defaultCutDate, 12),
            clinicalStatus: evaluateLabClinicalStatus(lab.analyte, lab.valueNumeric, patient),
            sourceLab: `Tarjetero (${filename})`,
            importJobId: jobId,
          });
        }
      }

      // Derivación automática de VFGe CKD-EPI 2021 cuando hay Creatinina sin VFGe en la misma fecha
      const creatLab = rec.labs.find((l) => l.analyte === 'Creatinina');
      const hasVfgeOnDate =
        creatLab &&
        (rec.labs.some((l) => l.analyte === 'VFGe') ||
          patient.labs.some(
            (l) => l.analyte === 'VFGe' && l.sampledAt.slice(0, 10) === creatLab.sampledAt.slice(0, 10)
          ));
      if (creatLab && !hasVfgeOnDate) {
        const derivedVfge = computeCkdEpi2021(creatLab.valueNumeric, patient.age, patient.sex);
        if (derivedVfge !== null) {
          patient.labs.unshift({
            id: `lab-${crypto.randomUUID().slice(0, 8)}`,
            analyte: 'VFGe',
            valueNumeric: derivedVfge,
            unit: 'mL/min/1.73m²',
            sampledAt: creatLab.sampledAt,
            operationalStatus: 'Resultado disponible',
            validityStatus: computeExamValidity(creatLab.sampledAt, state.defaultCutDate, 12),
            clinicalStatus: evaluateLabClinicalStatus('VFGe', derivedVfge, patient),
            sourceLab: `Cálculo automático CKD-EPI 2021 (${filename})`,
            importJobId: jobId,
          });
        }
      }

      for (const med of rec.medications) {
        const dupMed = patient.medications.some(
          (m) => normalizeHeader(m.drugName) === normalizeHeader(med.drugName) && !m.endedAt
        );
        if (!dupMed) {
          const baseDate = rec.controlDate || state.defaultCutDate;
          patient.medications.push({
            id: `med-${crypto.randomUUID().slice(0, 8)}`,
            drugName: med.drugName,
            activeIngredient: med.activeIngredient,
            dose: med.dose,
            frequency: 'Cada 24 horas',
            route: 'Oral',
            startedAt: baseDate,
            endedAt: null,
            adherence: 'Alta',
            intolerances: null,
            contraindications: null,
            responsibleName: rec.professionalName || activeUser.fullName,
            heartsStep: med.heartsStep,
            fofarProgram: true,
            lastDispensedAt: baseDate,
            coverageDays: 30,
            nextPickupDueAt: addDaysIso(baseDate, 30),
            prescriptionExpiresAt: addDaysIso(baseDate, 180),
            moriskyScore: 'Adherente',
          });
        }
      }

      const encSummary = `${rec.attentionType} Tarjetero Cardiovascular${
        rec.attentionTime ? ` · Hora: ${rec.attentionTime}` : ''
      }${rec.folioAor ? ` · Folio AOR: ${rec.folioAor}` : ''}${
        rec.heartsProtocol !== null ? ` · Protocolo HEARTS: ${rec.heartsProtocol ? 'Sí' : 'No'}` : ''
      }${rec.nutritionalStatus ? ` · Est. Nutricional: ${rec.nutritionalStatus}` : ''}${
        rec.hypoglycemiaWarning ? ` · Hipoglicemia: ${rec.hypoglycemiaWarning}` : ''
      }`;
      const existingEnc = patient.encounters.find(
        (e) =>
          e.encounterDate === rec.attentionDate &&
          normalizeHeader(e.professionalName) === normalizeHeader(rec.professionalName) &&
          e.summary === encSummary
      );
      if (!existingEnc) {
        patient.encounters.unshift({
          id: `enc-${crypto.randomUUID().slice(0, 8)}`,
          encounterDate: rec.attentionDate,
          encounterType: (rec.professionalRole as ClinicalEncounter['encounterType']) || 'Enfermería',
          professionalName: rec.professionalName,
          professionalRole: rec.professionalRole,
          modality: 'Presencial',
          summary: encSummary,
          sourceSystem: `Tarjetero (${filename})`,
          importJobId: jobId,
          rawPayload: rec.rawFields,
        });
      } else if (existingEnc.sourceSystem === `Tarjetero (${filename})`) {
        existingEnc.rawPayload = rec.rawFields;
      }

      mergeCapturedColumns(
        patient,
        rec.rawFields,
        filename,
        rec.controlDate || rec.attentionDate || state.defaultCutDate
      );

      if (patient.programStatus === 'Activo' && patient.sectorName === 'Sin sector') {
        const sectorNote =
          rec.dqNotes.find((n) => n.toLowerCase().includes('sector')) || 'Registro sin sector territorial asignado.';
        pushUniqueOpenDq(patient, 'Sin sector asignado', 'Media', sectorNote, `Detectado en carga ${filename}`, true);
      }

      const clinicalDiscrepancies = rec.dqNotes.filter((n) => !n.toLowerCase().includes('sector'));
      if (patient.programStatus === 'Activo' && clinicalDiscrepancies.length > 0) {
        const desc = clinicalDiscrepancies.join(' · ');
        pushUniqueOpenDq(
          patient,
          'Evaluación pendiente de validación',
          desc.includes('ERC') ? 'Alta' : 'Media',
          desc,
          `Consistencia MINSAL detectada en ${filename}`,
          false
        );
      }

      touchedPatients.add(patient);
      touchedPatientsWithAudit.add(patient);
    }
  } else if (importType === 'Evaluación Pie Diabético') {
    const instId = institutionId && institutionId !== 'ALL' ? institutionId : 'inst-curepto';
    const sectorLookup = buildSectorLookup(instId);

    for (const raw of rows) {
      const rec = raw as ParsedPieDiabeticoRecord;
      if (!rec || !rec.valid || !rec.fullName) {
        errorCount++;
        continue;
      }

      const patient = patientIndex.find({
        rutBody: rec.rutBody,
        pseudonymizedEhrId: toPseudoEhr(rec.rutBody),
        fullName: rec.fullName,
      });

      // Regla crítica: Pie Diabético NUNCA crea pacientes ni ingresa bajo control si no está en Tarjetero.
      if (!patient) {
        recordOmittedNotInTarjetero(rec.rutMasked, rec.fullName);
        continue;
      }
      if (patient.processingBlocked) {
        skippedBlockedCount++;
        continue;
      }

      const matchedSector = rec.sectorName ? sectorLookup.get(normalizeHeader(rec.sectorName)) : undefined;

      if (!hasReliableBirthDate(patient)) {
        const derivedFromDays =
          rec.derivedBirthDate ||
          deriveBirthDateFromAgeDays(rec.attentionDate, rec.ageDays, rec.age);
        if (isValidIsoDate(derivedFromDays)) {
          patient.birthDate = derivedFromDays;
          patient.birthDateSource = 'exact_days';
          patient.age = computeAgeAtDate(derivedFromDays, state.defaultCutDate, patient.age);
        }
      }
      if (rec.sectorName && rec.sectorName !== 'Sin sector' && patient.sectorName === 'Sin sector') {
        patient.sectorId = matchedSector?.id || patient.sectorId;
        patient.sectorName = matchedSector?.name || rec.sectorName;
      }
      if (rec.ecicepStratum) {
        patient.ecicep.stratum = rec.ecicepStratum;
        patient.ecicep.integratedCareActive = rec.ecicepStratum === 'G2' || rec.ecicepStratum === 'G3';
      }
      for (const cat of rec.diagnoses) {
        if (!patient.diagnoses.some((d) => d.category === cat && d.isActive)) {
          patient.diagnoses.push({
            id: `dx-${crypto.randomUUID().slice(0, 8)}`,
            conditionCode: rec.cie10Codes[0] || cat,
            conditionLabel: cat,
            category: cat,
            diagnosedAt: rec.attentionDate || state.defaultCutDate,
            isActive: true,
            source: `Evaluación Pie Diabético (${filename})`,
          });
        }
      }
      if (rec.attentionDate > patient.lastContactAt) {
        patient.lastContactAt = rec.attentionDate;
      }

      const existingLesions = patient.foot?.lesions || [];
      patient.foot = {
        id: patient.foot?.id || `foot-${patient.id}`,
        assessedAt: rec.attentionDate,
        ulcerHistory: rec.ulcerHistory || Boolean(patient.foot?.ulcerHistory),
        amputationHistory: rec.amputationHistory || Boolean(patient.foot?.amputationHistory),
        monofilamentLeft: rec.monofilamentStatus,
        monofilamentRight: rec.monofilamentStatus,
        pulsesStatus: rec.pulsesStatus,
        deformities: rec.deformity ? 'Deformidad registrada en pauta SISMAULE' : 'Sin deformidades',
        skinStatus:
          rec.riskCategory === 'Máximo / Pie ulcerado'
            ? 'Lesión activa'
            : patient.foot?.skinStatus || 'Íntegra',
        riskCategory: rec.riskCategory,
        lesions: existingLesions,
        podologyDate: rec.attentionDate,
        nextDueAt: rec.nextDueAt,
      };
      updatedCount++;

      const encounterTypeMapped: ClinicalEncounter['encounterType'] =
        rec.professionalRole === 'Médico'
          ? 'Médico'
          : rec.professionalRole === 'Podología'
          ? 'Podología'
          : 'Enfermería';
      const dupEnc = patient.encounters.some(
        (e) =>
          e.encounterDate === rec.attentionDate &&
          e.sourceSystem === `Pie Diabético (${filename})` &&
          e.professionalName === rec.professionalName
      );
      if (!dupEnc) {
        patient.encounters.unshift({
          id: `enc-${crypto.randomUUID().slice(0, 8)}`,
          encounterDate: rec.attentionDate,
          encounterType: encounterTypeMapped,
          professionalName: rec.professionalName,
          professionalRole: rec.professionalRole,
          modality: 'Presencial',
          summary: `Evaluación Pie Diabético (${rec.riskLabelRaw || rec.riskCategory}) · Sensibilidad: ${
            rec.protectiveSensitivityRaw || rec.monofilamentStatus
          } · Deformidad: ${rec.deformity ? 'Sí' : 'No'} · Pulsos ausentes: ${rec.absentPulses ? 'Sí' : 'No'} · Próx: ${
            rec.nextDueAt
          }`,
          sourceSystem: `Pie Diabético (${filename})`,
          importJobId: jobId,
          rawPayload: rec.rawFields,
        });
      }

      mergeCapturedColumns(patient, rec.rawFields, filename, rec.attentionDate || state.defaultCutDate);

      if (patient.sectorName === 'Sin sector') {
        pushUniqueOpenDq(
          patient,
          'Sin sector asignado',
          'Media',
          'Registro de Pie Diabético sin sector territorial asignado.',
          `Detectado en carga ${filename}`,
          true
        );
      }

      const footDiscrepancy = rec.dqNotes.find((n) => n.includes('Discrepancia en pauta Pie Diabético'));
      if (footDiscrepancy) {
        pushUniqueOpenDq(
          patient,
          'Evaluación pendiente de validación',
          'Alta',
          footDiscrepancy,
          `Detectado en carga ${filename}`,
          true
        );
      }

      touchedPatients.add(patient);
      touchedPatientsWithAudit.add(patient);
    }
  } else if (importType === 'Procedimientos de Podología') {
    const instId = institutionId && institutionId !== 'ALL' ? institutionId : 'inst-curepto';
    const sectorLookup = buildSectorLookup(instId);

    for (const raw of rows) {
      const rec = raw as ParsedPodologiaRecord;
      if (!rec || !rec.valid || !rec.fullName) {
        errorCount++;
        continue;
      }

      const patient = patientIndex.find({
        rutBody: rec.rutBody,
        pseudonymizedEhrId: toPseudoEhr(rec.rutBody),
        fullName: rec.fullName,
      });

      // Regla nominal: Procedimientos de Podología NUNCA crea pacientes nuevos ni los ingresa bajo control.
      if (!patient) {
        recordOmittedNotInTarjetero(rec.rutMasked, rec.fullName);
        continue;
      }
      if (patient.processingBlocked) {
        skippedBlockedCount++;
        continue;
      }

      const matchedSector = rec.sectorName ? sectorLookup.get(normalizeHeader(rec.sectorName)) : undefined;

      if (!hasReliableBirthDate(patient)) {
        const derivedFromDays =
          rec.derivedBirthDate ||
          deriveBirthDateFromAgeDays(rec.attentionDate, rec.ageDays, rec.age);
        if (isValidIsoDate(derivedFromDays)) {
          patient.birthDate = derivedFromDays;
          patient.birthDateSource = 'exact_days';
          patient.age = computeAgeAtDate(derivedFromDays, state.defaultCutDate, patient.age);
        }
      }
      if (rec.sectorName && rec.sectorName !== 'Sin sector' && patient.sectorName === 'Sin sector') {
        patient.sectorId = matchedSector?.id || patient.sectorId;
        patient.sectorName = matchedSector?.name || rec.sectorName;
      }
      if (rec.ecicepStratum) {
        patient.ecicep.stratum = rec.ecicepStratum;
        patient.ecicep.integratedCareActive = rec.ecicepStratum === 'G2' || rec.ecicepStratum === 'G3';
      }
      for (const cat of rec.diagnoses) {
        if (!patient.diagnoses.some((d) => d.category === cat && d.isActive)) {
          patient.diagnoses.push({
            id: `dx-${crypto.randomUUID().slice(0, 8)}`,
            conditionCode: rec.cie10Codes[0] || cat,
            conditionLabel: cat,
            category: cat,
            diagnosedAt: rec.attentionDate || state.defaultCutDate,
            isActive: true,
            source: `Procedimientos de Podología (${filename})`,
          });
        }
      }
      if (rec.attentionDate > patient.lastContactAt) {
        patient.lastContactAt = rec.attentionDate;
      }

      const existingPodDate = patient.foot?.podologyDate || null;
      const newestPodDate =
        !existingPodDate || rec.attentionDate >= existingPodDate ? rec.attentionDate : existingPodDate;

      if (patient.foot) {
        patient.foot.podologyDate = newestPodDate;
      } else {
        patient.foot = {
          id: `foot-${patient.id}`,
          assessedAt: rec.attentionDate,
          ulcerHistory: false,
          amputationHistory: false,
          monofilamentLeft: 'No evaluado',
          monofilamentRight: 'No evaluado',
          pulsesStatus: 'No evaluado',
          deformities: 'Sin registro de pauta Pie Diabético',
          skinStatus: 'Íntegra',
          riskCategory: 'No evaluado',
          lesions: [],
          podologyDate: newestPodDate,
          nextDueAt: null,
        };
      }

      const procSummary =
        rec.procedures.length > 0 ? rec.procedures.join(', ') : 'Procedimiento podológico registrado';
      const fullSummary = `Podología (${rec.settingRaw || rec.modality}): ${procSummary} · Diabético: ${
        rec.isDiabeticPatient ? 'Sí' : 'No'
      }${rec.workShift ? ` · ${rec.workShift}` : ''}`;

      const dupEnc = patient.encounters.some(
        (e) =>
          e.encounterDate === rec.attentionDate &&
          e.encounterType === 'Podología' &&
          e.sourceSystem === `Podología (${filename})` &&
          e.summary === fullSummary
      );
      if (!dupEnc) {
        patient.encounters.unshift({
          id: `enc-${crypto.randomUUID().slice(0, 8)}`,
          encounterDate: rec.attentionDate,
          encounterType: 'Podología',
          professionalName: rec.professionalName,
          professionalRole: rec.professionalRole || 'Podología',
          modality: rec.modality,
          summary: fullSummary,
          sourceSystem: `Podología (${filename})`,
          importJobId: jobId,
          rawPayload: rec.rawFields,
        });
      }

      mergeCapturedColumns(patient, rec.rawFields, filename, rec.attentionDate || state.defaultCutDate);
      touchedPatients.add(patient);
      touchedPatientsWithAudit.add(patient);
      updatedCount++;
    }
  } else if (importType === 'Procedimientos de Enfermería') {
    const instId = institutionId && institutionId !== 'ALL' ? institutionId : 'inst-curepto';
    const sectorLookup = buildSectorLookup(instId);

    for (const raw of rows) {
      const rec = raw as ParsedEnfermeriaRecord;
      if (!rec || !rec.valid || !rec.fullName) {
        errorCount++;
        continue;
      }

      const patient = patientIndex.find({
        rutBody: rec.rutBody,
        pseudonymizedEhrId: toPseudoEhr(rec.rutBody),
        fullName: rec.fullName,
      });

      // Regla nominal: Procedimientos de Enfermería NUNCA crea pacientes nuevos ni los ingresa bajo control.
      if (!patient) {
        recordOmittedNotInTarjetero(rec.rutMasked, rec.fullName);
        continue;
      }
      if (patient.processingBlocked) {
        skippedBlockedCount++;
        continue;
      }

      const matchedSector = rec.sectorName ? sectorLookup.get(normalizeHeader(rec.sectorName)) : undefined;

      if (!hasReliableBirthDate(patient)) {
        const derivedFromDays =
          rec.derivedBirthDate ||
          deriveBirthDateFromAgeDays(rec.attentionDate, rec.ageDays, rec.age);
        if (isValidIsoDate(derivedFromDays)) {
          patient.birthDate = derivedFromDays;
          patient.birthDateSource = 'exact_days';
          patient.age = computeAgeAtDate(derivedFromDays, state.defaultCutDate, patient.age);
        }
      }
      if (rec.sectorName && rec.sectorName !== 'Sin sector' && patient.sectorName === 'Sin sector') {
        patient.sectorId = matchedSector?.id || patient.sectorId;
        patient.sectorName = matchedSector?.name || rec.sectorName;
      }
      if (rec.ecicepStratum) {
        patient.ecicep.stratum = rec.ecicepStratum;
        patient.ecicep.integratedCareActive = rec.ecicepStratum === 'G2' || rec.ecicepStratum === 'G3';
      }
      for (const cat of rec.diagnoses) {
        if (!patient.diagnoses.some((d) => d.category === cat && d.isActive)) {
          patient.diagnoses.push({
            id: `dx-${crypto.randomUUID().slice(0, 8)}`,
            conditionCode: rec.cie10Codes[0] || cat,
            conditionLabel: cat,
            category: cat,
            diagnosedAt: rec.attentionDate || state.defaultCutDate,
            isActive: true,
            source: `Procedimientos de Enfermería (${filename})`,
          });
        }
      }
      if (rec.attentionDate > patient.lastContactAt) {
        patient.lastContactAt = rec.attentionDate;
      }

      // Si realizó Electrocardiograma (usando fecha explícita en celda o F.Atención), actualizar ecgLastAt para vigencia REM-P4
      const ecgAt = rec.ecgDate || rec.attentionDate;
      if (rec.performedEcg && (!patient.ecgLastAt || ecgAt >= patient.ecgLastAt)) {
        patient.ecgLastAt = ecgAt;
      }
      // Si realizó Toma de Holter, actualizar holterLastAt en la ficha del paciente
      const holterAt = rec.holterDate || rec.attentionDate;
      if (rec.performedHolter && (!patient.holterLastAt || holterAt >= patient.holterLastAt)) {
        patient.holterLastAt = holterAt;
      }
      // Si realizó Autocuidado Paciente Diabético o Test Visual, persistir última fecha vigente
      if (rec.performedDiabeticEducation && (!patient.diabeticEducationLastAt || rec.attentionDate >= patient.diabeticEducationLastAt)) {
        patient.diabeticEducationLastAt = rec.attentionDate;
      }
      if (rec.performedVisualTest && (!patient.visualTestLastAt || rec.attentionDate >= patient.visualTestLastAt)) {
        patient.visualTestLastAt = rec.attentionDate;
      }

      // Contexto ECICEP Paliativo / Domiciliario y úlcera venosa desde Enfermería
      if (rec.isPalliativeCare) {
        patient.palliativeCare = true;
        if (!patient.ecicep.ruralAccessBarriers) {
          patient.ecicep.ruralAccessBarriers = 'Programa Cuidados Paliativos / Atención Domiciliaria';
        }
      }
      if (rec.modality === 'Domiciliaria') {
        patient.homeboundCare = true;
      }
      if (rec.hasVenousUlcerWound) {
        patient.venousUlcerActive = true;
      }

      // Si registró curación compleja por úlcera de pie diabético, actualizar riesgo/lesión y seguimiento cada 14 días
      if (rec.hasDiabeticFootUlcer) {
        const nextWoundCheck = addDaysIso(rec.attentionDate, 14);
        if (patient.foot) {
          patient.foot.ulcerHistory = true;
          patient.foot.skinStatus = 'Lesión activa';
          patient.foot.riskCategory = 'Máximo / Pie ulcerado';
          if (!patient.foot.assessedAt || rec.attentionDate >= patient.foot.assessedAt) {
            patient.foot.assessedAt = rec.attentionDate;
            patient.foot.nextDueAt = nextWoundCheck;
          }
        } else {
          patient.foot = {
            id: `foot-${patient.id}`,
            assessedAt: rec.attentionDate,
            ulcerHistory: true,
            amputationHistory: false,
            monofilamentLeft: 'No evaluado',
            monofilamentRight: 'No evaluado',
            pulsesStatus: 'No evaluado',
            deformities: 'Sin registro de pauta Pie Diabético',
            skinStatus: 'Lesión activa',
            riskCategory: 'Máximo / Pie ulcerado',
            lesions: [],
            podologyDate: null,
            nextDueAt: nextWoundCheck,
          };
        }
      }

      const procSummary =
        rec.procedures.length > 0 ? rec.procedures.join(', ') : 'Procedimiento de enfermería registrado';
      const complexNote =
        rec.complexWoundType && normalizeHeader(rec.complexWoundType) !== 'no aplica'
          ? ` · Curación: ${rec.complexWoundType}`
          : '';
      const shiftNote = rec.workShift ? ` · ${rec.workShift}` : '';
      const fullSummary = `Enfermería (${rec.settingRaw || rec.modality}): ${procSummary}${complexNote} · Diabético: ${
        rec.isDiabeticPatient ? 'Sí' : 'No'
      }${shiftNote}`;

      const dupEnc = patient.encounters.some(
        (e) =>
          e.encounterDate === rec.attentionDate &&
          e.encounterType === 'Enfermería' &&
          e.sourceSystem === `Enfermería (${filename})` &&
          e.summary === fullSummary
      );
      if (!dupEnc) {
        patient.encounters.unshift({
          id: `enc-${crypto.randomUUID().slice(0, 8)}`,
          encounterDate: rec.attentionDate,
          encounterType: 'Enfermería',
          professionalName: rec.professionalName,
          professionalRole: rec.professionalTitleRaw || rec.professionalRole || 'Enfermería',
          modality: rec.modality,
          summary: fullSummary,
          sourceSystem: `Enfermería (${filename})`,
          importJobId: jobId,
          rawPayload: rec.rawFields,
        });
      }

      mergeCapturedColumns(patient, rec.rawFields, filename, rec.attentionDate || state.defaultCutDate);
      touchedPatients.add(patient);
      touchedPatientsWithAudit.add(patient);
      updatedCount++;
    }
  } else {
    // TODAS las demás importaciones (actuales y futuras: Laboratorio, FOFAR, Atenciones,
    // Pacientes, Diagnósticos, Agenda, Prestaciones u otras futuras) SOLO actualizan
    // pacientes previamente existentes desde el Tarjetero Cardiovascular.
    for (const row of rows) {
      const targetId = String(row.patientId || '').trim();
      const targetRutRaw = String(row.rutMasked || row.rut || targetId || '').trim();
      const targetRutBody = extractRutBody(targetRutRaw);
      const targetName = String(row.fullName || '').trim();

      if (!targetId && !targetRutBody && !targetName) {
        errorCount++;
        continue;
      }

      const patient = patientIndex.find({
        id: targetId,
        rutBody: targetRutBody,
        pseudonymizedEhrId: toPseudoEhr(targetRutBody),
        fullName: targetName,
      });

      if (!patient) {
        recordOmittedNotInTarjetero(targetRutRaw, targetName);
        continue;
      }
      if (patient.processingBlocked) {
        skippedBlockedCount++;
        continue;
      }

      if (importType === 'Laboratorio') {
        const val = Number(row.valueNumeric);
        if (Number.isNaN(val) || !row.analyte || !row.unit || !row.sampledAt) {
          errorCount++;
          continue;
        }
        patient.labs.push({
          id: `lab-${crypto.randomUUID().slice(0, 8)}`,
          analyte: String(row.analyte) as LaboratoryResult['analyte'],
          valueNumeric: val,
          unit: String(row.unit),
          sampledAt: String(row.sampledAt).slice(0, 10),
          operationalStatus: 'Resultado disponible',
          validityStatus: computeExamValidity(String(row.sampledAt).slice(0, 10), state.defaultCutDate, 12),
          clinicalStatus: 'Pendiente de validación',
          sourceLab: `Importación ${filename}`,
          importJobId: jobId,
        });
        mergeCapturedColumns(
          patient,
          row.__rawFields as Record<string, string | number | null> | undefined,
          filename,
          String(row.sampledAt || state.defaultCutDate).slice(0, 10)
        );
        touchedPatients.add(patient);
        insertedCount++;
      } else if (importType === 'Atenciones longitudinales') {
        const encDate = String(row.encounterDate || state.defaultCutDate);
        patient.encounters.unshift({
          id: `enc-${crypto.randomUUID().slice(0, 8)}`,
          encounterDate: encDate,
          encounterType: (row.encounterType as ClinicalEncounter['encounterType']) || 'Médico',
          professionalName: String(row.professionalName || 'Profesional importado'),
          professionalRole: 'PSCV',
          modality: 'Presencial',
          summary: String(row.summary || 'Atención importada desde planilla externa'),
          sourceSystem: `Archivo ${filename}`,
          importJobId: jobId,
          rawPayload: row.__rawFields as Record<string, string | number | null> | undefined,
        });
        mergeCapturedColumns(
          patient,
          row.__rawFields as Record<string, string | number | null> | undefined,
          filename,
          encDate
        );
        insertedCount++;
      } else if (importType === 'Farmacia / FOFAR') {
        const drugName = String(row.drugName || '').trim();
        const dispensedIso = String(row.lastDispensedAt || '').trim().slice(0, 10);
        if (!drugName || !dispensedIso) {
          errorCount++;
          continue;
        }
        const covRaw = Number(row.coverageDays);
        const coverageDays = !Number.isNaN(covRaw) && covRaw >= 7 && covRaw <= 180 ? covRaw : 30;
        const nextPickupDueAt = addDaysIso(dispensedIso, coverageDays);
        const prescriptionExpiresAt = String(row.prescriptionExpiresAt || '').trim()
          ? String(row.prescriptionExpiresAt).trim().slice(0, 10)
          : addDaysIso(dispensedIso, 180);
        const adherenceRaw = String(row.adherence || 'Alta').trim();
        const adherence: Medication['adherence'] =
          adherenceRaw === 'Baja' || adherenceRaw === 'Parcial' || adherenceRaw === 'No evaluada'
            ? adherenceRaw
            : 'Alta';

        const existingMed = patient.medications.find(
          (m) => !m.endedAt && normalizeHeader(m.drugName) === normalizeHeader(drugName)
        );
        if (existingMed) {
          existingMed.lastDispensedAt = dispensedIso;
          existingMed.coverageDays = coverageDays;
          existingMed.nextPickupDueAt = nextPickupDueAt;
          existingMed.prescriptionExpiresAt = prescriptionExpiresAt;
          existingMed.adherence = adherence;
          existingMed.fofarProgram = true;
          existingMed.moriskyScore = adherence === 'Alta' ? 'Adherente' : 'No adherente';
          if (row.dose) existingMed.dose = String(row.dose);
          updatedCount++;
        } else {
          patient.medications.push({
            id: `med-${crypto.randomUUID().slice(0, 8)}`,
            drugName,
            activeIngredient: drugName,
            dose: String(row.dose || 'Según receta FOFAR'),
            frequency: 'Cada 24 horas',
            route: 'Oral',
            startedAt: dispensedIso,
            endedAt: null,
            adherence,
            intolerances: null,
            contraindications: null,
            responsibleName: activeUser.fullName,
            fofarProgram: true,
            lastDispensedAt: dispensedIso,
            coverageDays,
            nextPickupDueAt,
            prescriptionExpiresAt,
            moriskyScore: adherence === 'Alta' ? 'Adherente' : 'No adherente',
          });
          insertedCount++;
        }

        patient.encounters.unshift({
          id: `enc-${crypto.randomUUID().slice(0, 8)}`,
          encounterDate: dispensedIso,
          encounterType: 'Químico Farmacéutico / FOFAR',
          professionalName: activeUser.fullName,
          professionalRole: 'FOFAR',
          modality: 'Presencial',
          summary: `Importación FOFAR (${filename}): ${drugName} · retiro ${dispensedIso} (${coverageDays} días)`,
          sourceSystem: `Archivo ${filename}`,
          importJobId: jobId,
          rawPayload: row.__rawFields as Record<string, string | number | null> | undefined,
        });
        mergeCapturedColumns(
          patient,
          row.__rawFields as Record<string, string | number | null> | undefined,
          filename,
          dispensedIso
        );
        touchedPatients.add(patient);
      } else {
        // Pacientes, Diagnósticos, Agenda, Prestaciones o cualquier futuro tipo de archivo:
        // solo enriquece datos complementarios de pacientes ya registrados en el Tarjetero.
        const patientSectorLookup = buildSectorLookup(patient.institutionId || targetInstId);
        let changed = false;

        const rawSector = String(row.sectorName || '').trim();
        if (rawSector && normalizeHeader(rawSector) !== 'sin sector') {
          const matchedSector = patientSectorLookup.get(normalizeHeader(rawSector));
          const nextSectorName = matchedSector?.name || rawSector;
          const nextSectorId = matchedSector?.id || patient.sectorId;
          if (patient.sectorName !== nextSectorName || patient.sectorId !== nextSectorId) {
            patient.sectorName = nextSectorName;
            patient.sectorId = nextSectorId;
            if (matchedSector && !String(row.rurality || '').trim()) {
              patient.rurality = matchedSector.rurality === 'Rural' ? 'Rural' : 'Urbano';
            }
            changed = true;
          }
        }

        const rawRurality = normalizeHeader(String(row.rurality || '').trim());
        if (rawRurality === 'rural' || rawRurality === 'urbano') {
          const nextRurality: Patient['rurality'] = rawRurality === 'rural' ? 'Rural' : 'Urbano';
          if (patient.rurality !== nextRurality) {
            patient.rurality = nextRurality;
            changed = true;
          }
        }

        const rawBirthDate = String(row.birthDate || '').trim();
        if (rawBirthDate) {
          const parsedBirth = parseFlexibleClinicalDate(rawBirthDate, null);
          if (isValidIsoDate(parsedBirth)) {
            const birthY = Number(parsedBirth.slice(0, 4));
            const maxYear = Number(state.defaultCutDate.slice(0, 4)) || new Date().getFullYear();
            if (birthY >= 1900 && birthY <= maxYear) {
              if (patient.birthDate !== parsedBirth || patient.birthDateSource !== 'manual') {
                patient.birthDate = parsedBirth;
                patient.birthDateSource = 'manual';
                patient.age = computeAgeAtDate(parsedBirth, state.defaultCutDate, patient.age);
                changed = true;
              }
            }
          }
        }

        const rawPhone = String(row.phoneMasked || row.phone || '').trim();
        if (rawPhone && normalizeHeader(rawPhone) !== 'sin telefono registrado') {
          if (patient.phoneMasked !== rawPhone) {
            patient.phoneMasked = rawPhone;
            changed = true;
          }
        }

        const rawAddress = String(row.addressLocality || '').trim();
        if (rawAddress) {
          if (patient.addressLocality !== rawAddress) {
            patient.addressLocality = rawAddress;
            changed = true;
          }
        }

        const rawSex = normalizeHeader(String(row.sex || '').trim());
        if (rawSex === 'm' || rawSex.startsWith('masc') || rawSex === 'f' || rawSex.startsWith('fem')) {
          const nextSex: Patient['sex'] =
            rawSex === 'm' || rawSex.startsWith('masc') ? 'Masculino' : 'Femenino';
          if (patient.sex !== nextSex) {
            patient.sex = nextSex;
            changed = true;
          }
        }

        mergeCapturedColumns(
          patient,
          row.__rawFields as Record<string, string | number | null> | undefined,
          filename,
          state.defaultCutDate
        );
        if (changed) {
          touchedPatients.add(patient);
          touchedPatientsWithAudit.add(patient);
          updatedCount++;
        }
      }
    }
  }

  if (touchedPatients.size > 0) {
    const touchedList = Array.from(touchedPatients);
    if (recomputePatientsBatchAndNeeds) {
      recomputePatientsBatchAndNeeds(touchedList);
    } else {
      for (const p of touchedList) {
        recomputePatientAndNeeds(p);
      }
    }
    for (const p of touchedPatientsWithAudit) {
      recordAutomaticDqAudits(p, filename);
    }
  }

  const omittedNotInTarjeteroSamples = Array.from(omittedNotInTarjeteroSamplesSet);
  const notes: string[] = [];
  if (omittedNotInTarjeteroCount > 0) {
    notes.push(
      `Regla nominal Tarjetero: ${omittedNotInTarjeteroCount} registro(s) omitido(s) por no figurar previamente en Tarjetero Cardiovascular (no ingresan como pacientes bajo control).`
    );
  }
  if (skippedBlockedCount > 0) {
    notes.push(
      `Bloqueo técnico ARCOP (Ley N° 21.719): ${skippedBlockedCount} actualización(es) omitida(s) por solicitud activa de oposición o rectificación.`
    );
  }
  const ruleNote = notes.length > 0 ? notes.join(' ') : undefined;

  const job: ImportJob = {
    id: jobId,
    institutionId: institutionId || 'inst-curepto',
    filename: filename || 'archivo_importado.xlsx',
    importType,
    totalRows: rows.length,
    insertedCount,
    updatedCount,
    errorCount,
    omittedNotInTarjeteroCount: omittedNotInTarjeteroCount > 0 ? omittedNotInTarjeteroCount : 0,
    omittedNotInTarjeteroSamples: omittedNotInTarjeteroSamples.length > 0 ? omittedNotInTarjeteroSamples : undefined,
    ruleNote,
    status:
      errorCount > 0 || omittedNotInTarjeteroCount > 0 || skippedBlockedCount > 0
        ? 'Completado con observaciones'
        : 'Completado',
    executedBy: activeUser.fullName,
    executedAt: new Date().toISOString(),
    templateName,
  };

  state.importJobs.unshift(job);

  return {
    job,
    minimizationSummary: {
      active: minimizeSensitive,
      omittedSensitiveColumns: Array.from(omittedSensitiveColsSet),
    },
    omittedNotInTarjeteroCount,
    omittedNotInTarjeteroSamples,
    skippedBlockedCount,
  };
}
