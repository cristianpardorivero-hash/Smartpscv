# Documentación Técnica, Manual de Usuario y Despliegue Institucional — PSCV Intelligence PRO

## 1. Separación Arquitectónica de Capas

1. **Capa Clínica y Estadística (`src/shared/rulesEngine.ts`, `src/shared/roles.ts`, `src/shared/types.ts`):** Concentra el motor determinístico versionado, separación explícita entre metas clínicas individuales (`getIndividualClinicalTargets`), criterios estadísticos REM (`computeREMP4Breakdown`) y metas institucionales (`evaluateTargetStatus`), recálculo temporal por fecha de corte (`recomputePatientClinicalState`), matriz KDIGO, programación asistencial y métricas de resolución.
2. **Capa de Persistencia (`src/server/repository.ts`):** Encapsula lectura/escritura atómica del estado en servidor, deduplicación de necesidades y citas, registro de eventos de auditoría y creación automática de rescates ante inasistencias.
3. **Capa API y Seguridad (`server.ts`, `src/server/copilot.ts`):** Endpoints REST validados con Zod, verificación RBAC por rol (`x-pscv-user-id`), enmascaramiento de detalle clínico para `SOME` (`canViewClinicalDetail: false`) y proxy Gemini estrictamente anonimizado.
4. **Capa Visual (`src/App.tsx`, `src/client/*`):** Componentes puros y accesibles (`KpiCard`, `ChartTooltip`, `FilterBar`, `ModalDialog`, `SideDrawer`) sin reglas clínicas codificadas manualmente ni mutaciones directas de negocio.

## 2. Documentación de API REST (`/api/*`)

| Método | Ruta | Descripción | Permiso requerido |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Estado del servicio y modo operativo (`demo` / `institutional`) | Público interno |
| `GET` | `/api/bootstrap` | Catálogo de establecimientos, sectores, roles, reglas normalizadas, documentos normativos, cohortes y notificaciones | Autenticado |
| `GET` | `/api/workspace` | Nómina recalculada a `cutDate`, necesidades, citas y rescates filtrados (enmascara clínica para `SOME`) | Autenticado |
| `GET` | `/api/patients/:id` | Detalle de ficha del paciente (registra `ACCESO_FICHA` en auditoría; enmascara clínica para `SOME`) | Autenticado |
| `POST` | `/api/patients/:id/vitals` | Registro longitudinal de PA y antropometría + recálculo determinístico | `canEditClinical` |
| `POST` | `/api/patients/:id/labs` | Registro longitudinal de exámenes + recálculo KDIGO / DM2 / LDL | `canEditClinical` |
| `POST` | `/api/patients/:id/foot` | Registro estructurado de pie diabético (monofilamento, pulsos, marcadores SVG) | `canEditClinical` |
| `POST` | `/api/patients/:id/retinal` | Actualización completa de estado, fecha, prestador y GES retinal | `canEditClinical` |
| `POST` | `/api/patients/:id/ecicep` | Actualización de estratificación G0–G3, objetivos y Plan de Cuidados ECICEP | `canEditClinical` |
| `POST` | `/api/patients/:id/medications` | Conciliación farmacológica profesional | `canEditClinical` |
| `POST` | `/api/patients/:id/cv-risk/validate` | Validación profesional de riesgo cardiovascular | `canEditClinical` |
| `PATCH` | `/api/patients/:id/referrals/:refId` | Transición operativa de derivación a especialidad | `canEditClinical \| canManageAppointments` |
| `POST` | `/api/needs/:id/validate` | Validación profesional de necesidad clínica (`validatedBy`, `validatedAt`) | `canEditClinical` |
| `PATCH` | `/api/needs/:id` | Gestión de necesidad prioritaria (asignar responsable, posponer, resolver, descartar) | `canEditClinical \| canManageAppointments` |
| `POST` | `/api/appointments` | Solicitud/creación deduplicada y vinculación a necesidad | `canManageAppointments` |
| `POST` | `/api/appointments/bulk` | Solicitud masiva deduplicada desde nómina de pacientes | `canManageAppointments` |
| `PATCH` | `/api/appointments/:id` | Transición Kanban/Calendario, cierre automático de necesidad vinculada y creación automática de rescate ante inasistencia | `canManageAppointments` |
| `POST` | `/api/rescues/:id/attempt` | Registro de intento de rescate en 5 modalidades | `canEditClinical \| canManageAppointments` |
| `POST/DELETE` | `/api/cohorts` | Creación y eliminación de cohortes clínicas dinámicas o históricas | `canEditClinical \| canExportNominal` |
| `PATCH/POST` | `/api/rules` | Creación de reglas borrador, edición y validación normativa controlada | `canManageRules` |
| `POST` | `/api/imports/execute` | Carga masiva validada desde Excel/CSV con preservación histórica | `canImportData` |
| `POST` | `/api/rem/snapshots` | Generación de corte estadístico REM | `canCloseREM` |
| `GET` | `/api/audit` | Lectura de bitácora inmutable | `canViewAudit` |
| `POST` | `/api/audit/export` | Registro auditable de exportaciones Excel/PDF | Autenticado |
| `PATCH` | `/api/users/:id` | Activación, MFA y sectorización de cuentas RBAC | `canManageUsers` |
| `GET` | `/api/fhir/Patient/:id` | Exportación Bundle HL7 FHIR R4 / CL Core (bloqueado para `SOME`) | `canViewClinicalDetail` |
| `POST` | `/api/copilot/query` | Consulta en lenguaje natural a `gemini-4-hydrogen` solo con agregaciones sin PII | Autenticado |

## 3. Registro de Funcionalidades Implementadas vs Pendientes de Integración

### Implementadas y Operativas (Ambiente Demostrativo con Persistencia en Servidor)
- **Shell Enterprise Responsivo:** Menú lateral colapsable en escritorio y deslizable en móvil, barra global sincronizada (`Establecimiento`, `Sector`, `Período <-> Fecha de Corte`), cierre con `Escape` y clic exterior, tema claro/oscuro WCAG AA.
- **Dashboard Ejecutivo (6 pestañas):** Indicadores con `KpiCard`, matriz KDIGO, tooltips legibles, semaforización de metas y drilldown directo a nómina filtrada.
- **Ficha Individual Profesionalizada (18 secciones en 3 grupos):** Reseteo de formularios al cambiar de paciente, metas individualizadas dinámicas, validación/citación inline de necesidades, esquema plantar interactivo completo (marcaje tipificado y eliminación), edición completa de tamizaje retinal, objetivos editables en Plan ECICEP, historial longitudinal unificado de gestiones y restricción clínica automática para `SOME`.
- **Centro de Prioridades + Citas y Agenda + Continuidad:** Métricas de resolución (`computePriorityResolutionMetrics`), validación profesional, asignación de responsables, citación deduplicada, vistas **Calendario**, **Kanban**, **Lista**, **Profesional** y **Sector** diferenciando sugerencias de control vs citas agendadas, creación/edición de citas y activación automática de rescate ante inasistencias.
- **Motor Central de Reglas y Gobernanza:** Reglas clasificadas por ámbito (`Meta clínica individual`, `Criterio estadístico REM`, `Meta institucional`), vigencia, historial de versiones, creación de borradores, simulador interactivo con casos de prueba automatizados y bloqueo estricto de reglas no validadas (`REM-P4-2026`, `CONS-2026-LDL`).
- **Importaciones, Cohortes, Programación, Simulador, REM, Auditoría y Copilot:** Importación guiada de 11 pasos con plantillas reales para los 3 tipos de archivo, registro auditable de exportaciones Excel/PDF, gestión de usuarios RBAC y proxy Gemini anonimizado.

### Pendientes de Integración Externa (Señalizadas Explícitamente en UI)
- Conexión productiva bidireccional con Ficha Clínica Electrónica **SIDRA / Rayen** (adaptador HL7 FHIR R4 / CL Core preparado en `/api/fhir/Patient/:id`).
- Recepción automática desde **Laboratorio Clínico (LIS)**, interoperabilidad directa con **SIGGES** y envío automatizado a plataforma **DEIS / REM**.
- Validación normativa definitiva de celdas **DEIS 2026** y umbrales del **Consenso Prevención CV 2026** (se mantienen inactivas en UI y motor hasta aprobación oficial).
- Despliegue sobre **PostgreSQL 15+** con proveedor de identidad institucional (**OIDC / ClaveÚnica / LDAP**) usando `db/migrations/001_initial_schema.sql`.

## 4. Instrucciones para Despliegue Institucional (Servicio de Salud Maule)

1. Aprovisionar base de datos PostgreSQL 15+ en servidor institucional intramuros (o red MINSAL).
2. Ejecutar `psql -f db/migrations/001_initial_schema.sql` para crear el esquema relacional e índices.
3. Configurar variables de entorno (`INSTITUTIONAL_MODE=institutional`, `DATABASE_URL`, `SESSION_SECRET`) e integrar proveedor de identidad institucional.
4. Ejecutar `npm run build` y levantar el servicio con `npm start` detrás de proxy inverso TLS (HTTPS obligatorio conforme a Ley 21.719).
