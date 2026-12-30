import { CopilotStructuredResponse } from '../../shared/types';

export type CopilotSeverity = 'CRITICA' | 'ALTA' | 'MEDIA' | 'BAJA' | 'INFO';

export interface ParsedScopeSummary {
  establishment?: string;
  sector?: string;
  evaluatedUsers?: number;
  historicalUsers?: number;
}

export interface ParsedSeveritySummary {
  version?: string;
  critica: number;
  alta: number;
  media: number;
  baja: number;
  urgentRedFlags: number;
}

export interface ParsedMetricItem {
  label: string;
  pct: number;
  fraction?: string;
  note?: string;
}

export interface ParsedRuleFinding {
  raw: string;
  code: string;
  severity: CopilotSeverity;
  severityLabel: string;
  category: string;
  count: number;
  reference?: string;
}

export interface ParsedSectorRow {
  sector: string;
  active: number;
  htaPct: number;
  dm2Pct: number;
  renalPct: number;
  missed: number;
}

export interface ParsedTrendRow {
  month: string;
  htaPct: number;
  dm2Pct: number;
  activeCount: number;
}

export interface ParsedContinuitySummary {
  missedPatients: number;
  missedPct: number;
  inRescue: number;
  openNeeds: number;
}

export interface ParsedActionItem {
  raw: string;
  ruleCode?: string;
  caseLabel?: string;
  severity: CopilotSeverity;
  body: string;
  isGesReview: boolean;
}

export interface ParsedCopilotReport {
  scope: ParsedScopeSummary | null;
  severity: ParsedSeveritySummary | null;
  metrics: ParsedMetricItem[];
  continuity: ParsedContinuitySummary | null;
  ruleFindings: ParsedRuleFinding[];
  sectorRows: ParsedSectorRow[];
  trendRows: ParsedTrendRow[];
  gesSummary: string[];
  otherNotes: string[];
  actions: ParsedActionItem[];
}

export function cleanDisplayRuleIds(text: string): string {
  return text.replace(/\b(R\d{2})_[A-Z0-9_]+\b/g, '$1');
}

function normalizeSeverity(raw: string, code: string): CopilotSeverity {
  const upper = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  if (upper.includes('BANDERA ROJA') || upper.includes('CRITIC') || ['R01', 'R02', 'R03'].includes(code)) {
    return 'CRITICA';
  }
  if (upper.includes('ALTA')) return 'ALTA';
  if (upper.includes('MEDIA')) return 'MEDIA';
  if (upper.includes('BAJA') || upper.includes('PREVENT')) return 'BAJA';
  return 'INFO';
}

function displaySeverityLabel(sev: CopilotSeverity, rawLabel?: string): string {
  if (rawLabel && /bandera roja/i.test(rawLabel)) return 'Bandera Roja';
  if (sev === 'CRITICA') return 'Crítica';
  if (sev === 'ALTA') return 'Alta';
  if (sev === 'MEDIA') return 'Media';
  if (sev === 'BAJA') return 'Preventiva';
  return 'Informativa';
}

function pushUniqueMetric(list: ParsedMetricItem[], item: ParsedMetricItem) {
  if (list.some((m) => m.label.toLowerCase() === item.label.toLowerCase())) return;
  list.push(item);
}

export function parseCopilotReport(response: CopilotStructuredResponse): ParsedCopilotReport {
  let scope: ParsedScopeSummary | null = null;
  let severity: ParsedSeveritySummary | null = null;
  let continuity: ParsedContinuitySummary | null = null;
  const metrics: ParsedMetricItem[] = [];
  const ruleFindings: ParsedRuleFinding[] = [];
  const sectorRows: ParsedSectorRow[] = [];
  const trendRows: ParsedTrendRow[] = [];
  const gesSummary: string[] = [];
  const otherNotes: string[] = [];

  for (const rawLine of response.datosUtilizados) {
    const line = cleanDisplayRuleIds(rawLine).trim();
    if (!line) continue;

    // 1. Ámbito line
    const scopeMatch = line.match(
      /^Ámbito:\s*([^·]+?)\s*·\s*([^·]+?)\s*·\s*Cohorte activa evaluada:\s*(\d+)\s*usuarios?(?:\s*\(histórico:\s*(\d+)\))?\.?$/i
    );
    if (scopeMatch) {
      scope = {
        establishment: scopeMatch[1].trim(),
        sector: scopeMatch[2].trim(),
        evaluatedUsers: Number(scopeMatch[3]),
        historicalUsers: scopeMatch[4] ? Number(scopeMatch[4]) : undefined,
      };
      continue;
    }

    // 2. Alertas Motor severity summary line
    const sevMatch = line.match(
      /^Alertas Motor\s*(v[\d.]+)?:\s*(\d+)\s*críticas?,\s*(\d+)\s*altas?,\s*(\d+)\s*medias?,\s*(\d+)\s*preventivas?(?:\s*\((\d+)\s*usuarios? con bandera roja urgente\))?\.?$/i
    );
    if (sevMatch) {
      severity = {
        version: sevMatch[1] || undefined,
        critica: Number(sevMatch[2]),
        alta: Number(sevMatch[3]),
        media: Number(sevMatch[4]),
        baja: Number(sevMatch[5]),
        urgentRedFlags: sevMatch[6] ? Number(sevMatch[6]) : 0,
      };
      continue;
    }

    // 3. Continuity line
    const contMatch = line.match(
      /^Continuidad del cuidado:\s*(\d+)\s*inasistentes?\s*\(([\d.]+)%\)\s*·\s*(\d+)\s*en rescate\s*·\s*(\d+)\s*necesidades? abiertas\.?$/i
    );
    if (contMatch) {
      continuity = {
        missedPatients: Number(contMatch[1]),
        missedPct: Number(contMatch[2]),
        inRescue: Number(contMatch[3]),
        openNeeds: Number(contMatch[4]),
      };
      continue;
    }

    // 4. Sector comparison row
    const sectorMatch = line.match(
      /^(.+?):\s*(\d+)\s*activos?\s*·\s*HTA\s*([\d.]+)%\s*·\s*DM2\s*([\d.]+)%\s*·\s*Renal\s*([\d.]+)%\s*·\s*(\d+)\s*inasistentes?\.?$/i
    );
    if (sectorMatch) {
      sectorRows.push({
        sector: sectorMatch[1].trim(),
        active: Number(sectorMatch[2]),
        htaPct: Number(sectorMatch[3]),
        dm2Pct: Number(sectorMatch[4]),
        renalPct: Number(sectorMatch[5]),
        missed: Number(sectorMatch[6]),
      });
      continue;
    }

    // 5. Monthly trend row
    const trendMatch = line.match(
      /^(\d{4}-\d{2}|[A-Za-zÁ-ú]{3,}\s*\d{2,4}):\s*HTA\s*([\d.]+)%\s*·\s*DM2\s*([\d.]+)%\s*·\s*Activos?\s*(\d+)\.?$/i
    );
    if (trendMatch) {
      trendRows.push({
        month: trendMatch[1].trim(),
        htaPct: Number(trendMatch[2]),
        dm2Pct: Number(trendMatch[3]),
        activeCount: Number(trendMatch[4]),
      });
      continue;
    }

    // 6. Rule finding line: [R02 · CRÍTICA] Bandera Roja · HTA: 1 usuario(s) — guía.
    const ruleMatch = line.match(
      /^\[(R\d{2})\s*·\s*([^\]]+)\]\s*(?:([^:]+?):\s*)?(\d+)\s*usuario\(s\)(?:\s*(?:—|-|\()\s*([^)]+?)\)?\.?)?\.?$/i
    );
    if (ruleMatch) {
      const code = ruleMatch[1].toUpperCase();
      const rawSev = ruleMatch[2].trim();
      const sev = normalizeSeverity(rawSev, code);
      ruleFindings.push({
        raw: line,
        code,
        severity: sev,
        severityLabel: displaySeverityLabel(sev, rawSev),
        category: (ruleMatch[3] || 'Hallazgo normativo').trim(),
        count: Number(ruleMatch[4]),
        reference: ruleMatch[5]?.trim().replace(/\.$/, '') || undefined,
      });
      continue;
    }

    // 7. Compact multi-KPI lines (e.g. "HTA 62.5% (30/48) · DM2 57.5% (23/40) · LDL 5.9% (3/51).")
    if (line.includes(' · ') && /%/.test(line) && !/^Garantías GES/i.test(line)) {
      const parts = line.replace(/\.$/, '').split(/\s*·\s*/);
      let matchedAll = false;
      const tempMetrics: ParsedMetricItem[] = [];
      let trailingNote: string | undefined;

      for (const part of parts) {
        const m = part.match(/^(.+?):?\s*([\d.]+)%(?:\s*\((\d+\/\d+)\))?$/);
        if (m) {
          matchedAll = true;
          tempMetrics.push({
            label: m[1].trim().replace(/:$/, ''),
            pct: Number(m[2]),
            fraction: m[3] || undefined,
          });
        } else if (tempMetrics.length > 0 && /vigencia/i.test(part)) {
          trailingNote = part.trim();
        } else {
          matchedAll = false;
          break;
        }
      }

      if (matchedAll && tempMetrics.length > 0) {
        if (trailingNote && tempMetrics.length === 1) {
          tempMetrics[0].note = trailingNote;
        }
        tempMetrics.forEach((item) => pushUniqueMetric(metrics, item));
        continue;
      }
    }

    // 8. Single KPI line (e.g. "HTA compensada: 62.5% (30/48).")
    const singleKpiMatch = line.match(/^([^:]+):\s*([\d.]+)%(?:\s*\((\d+\/\d+)\))?\.?$/);
    if (singleKpiMatch) {
      pushUniqueMetric(metrics, {
        label: singleKpiMatch[1].trim(),
        pct: Number(singleKpiMatch[2]),
        fraction: singleKpiMatch[3] || undefined,
      });
      continue;
    }

    // 9. GES summary line
    if (/^Garantías GES/i.test(line)) {
      const cleaned = line.replace(/^Garantías GES[^:]*:\s*/i, '').replace(/\.$/, '');
      cleaned
        .split(/\s*·\s*/)
        .filter(Boolean)
        .forEach((g) => gesSummary.push(g));
      continue;
    }

    otherNotes.push(line);
  }

  // Extract control multifactorial if present in resumen and not yet in metrics
  const multiMatch = response.resumen.match(/control multifactorial\s*([\d.]+)%\s*\((\d+\/\d+)\)/i);
  if (multiMatch) {
    pushUniqueMetric(metrics, {
      label: 'Control multifactorial',
      pct: Number(multiMatch[1]),
      fraction: multiMatch[2],
    });
  }

  // Build severity lookup from parsed rule findings
  const ruleSeverityMap = new Map<string, CopilotSeverity>();
  for (const rf of ruleFindings) {
    ruleSeverityMap.set(rf.code, rf.severity);
  }

  const actions: ParsedActionItem[] = response.accionesSugeridas.map((rawAction) => {
    const line = cleanDisplayRuleIds(rawAction).trim();
    const isGesReview = /revisar activaci[óo]n.*ges/i.test(line);

    // Format: [R14 · ALTA · 16 casos] Body... OR [R14 · 16 casos] Body...
    const actMatch = line.match(/^\[(R\d{2})(?:\s*·\s*([A-ZÁÉÍÓÚa-záéíóú]+))?\s*·\s*([^\]]+)\]\s*(.+)$/);
    if (actMatch) {
      const code = actMatch[1].toUpperCase();
      const maybeSev = actMatch[2] || '';
      const caseLabel = actMatch[3].trim();
      const body = actMatch[4].trim();
      const inferredSev =
        ruleSeverityMap.get(code) ??
        (maybeSev ? normalizeSeverity(maybeSev, code) : normalizeSeverity('', code));
      return {
        raw: line,
        ruleCode: code,
        caseLabel,
        severity: inferredSev,
        body,
        isGesReview,
      };
    }

    return {
      raw: line,
      severity: isGesReview
        ? 'INFO'
        : /emergencia|inmediat|urgente/i.test(line)
        ? 'CRITICA'
        : 'INFO',
      body: line,
      isGesReview,
    };
  });

  // Sort rule findings by clinical severity (CRITICA -> ALTA -> MEDIA -> BAJA -> INFO)
  const sevRank: Record<CopilotSeverity, number> = {
    CRITICA: 0,
    ALTA: 1,
    MEDIA: 2,
    BAJA: 3,
    INFO: 4,
  };
  ruleFindings.sort((a, b) => sevRank[a.severity] - sevRank[b.severity] || b.count - a.count);

  return {
    scope,
    severity,
    metrics,
    continuity,
    ruleFindings,
    sectorRows,
    trendRows,
    gesSummary,
    otherNotes,
    actions,
  };
}
