# PSCV Intelligence PRO

Plataforma Integral de Gestión Cardiovascular, Cardiorrenal e Inteligencia Sanitaria para Atención Primaria y Hospitales Comunitarios de Chile (**Institución inicial: Hospital de Curepto, Servicio de Salud Maule**).

> **Alcance y Seguridad Clínica:** Esta plataforma es complementaria a la ficha clínica electrónica institucional. No sustituye la evaluación profesional, la prescripción médica ni los registros oficiales. En su entorno demostrativo opera exclusivamente con **datos 100% sintéticos**.

## Arquitectura Tecnológica

- **Frontend:** React 19, TypeScript estricto, Tailwind CSS v4 (modo claro y oscuro), Lucide Icons, Recharts, TanStack Table v9 (`@tanstack/react-table/legacy`), TanStack Query, Zod, SheetJS (`xlsx`), jsPDF.
- **Componentes Reutilizables (`src/client/components/ui.tsx`):** `KpiCard`, `ChartTooltip`, `FilterBar`, `ModalDialog`, `ConfirmDialog`, `SideDrawer`, `SectionHeader`, `StatusIndicator`, `Surface`, `SkeletonRows`, `EmptyState`.
- **Backend:** Node.js + Express (`server.ts`), validación estricta de entradas con Zod, control de acceso basado en roles (RBAC de 12 perfiles incluyendo restricción clínica para `SOME` vía `canViewClinicalDetail`), bitácora de auditoría inmutable (incluyendo registro de exportaciones y validaciones), adaptador HL7 FHIR R4 / CL Core de preparación, y proxy server-side hacia `@google/genai` (`gemini-4-hydrogen`) exclusivamente sobre agregaciones anonimizadas sin PII.
- **Persistencia (`src/server/repository.ts`):** Patrón Repositorio desacoplado con almacenamiento atómico en servidor (`data/pscv_store.json`) para modo demostrativo, y esquema relacional PostgreSQL completo en `db/migrations/001_initial_schema.sql` listo para despliegue en servidores institucionales del Servicio de Salud Maule.
- **Motor Central de Reglas y Estadísticas (`src/shared/rulesEngine.ts`):** Lógica clínica, metas individualizadas, cálculos REM/KDIGO, programación asistencial, simulador de metas y métricas de resolución centralizados y versionados. Ninguna regla sin validación normativa puede generar alertas clínicas activas.

## Instalación y Ejecución Local

1. Instalar dependencias:
   ```bash
   npm install
   ```
2. Configurar variables de entorno (copiar `.env.example` a `.env` si se ejecuta fuera de AI Studio):
   - `GEMINI_API_KEY`: requerida en el servidor solo para consultar a **PSCV Copilot**.
   - `PORT`: `3000`.
3. Iniciar servidor de desarrollo full-stack:
   ```bash
   npm run dev
   ```
4. Ejecutar pruebas automatizadas, verificación de tipos y build de producción:
   ```bash
   npm test
   npm run lint
   npm run build
   ```

## Documentación Complementaria

Revise `docs/MANUAL_Y_ARQUITECTURA.md` para acceder a:
- Documentación de API REST (`/api/*`).
- Manual de usuario clínico y operativo.
- Registro detallado de funcionalidades implementadas y funcionalidades pendientes de integración institucional.
- Guía de despliegue en infraestructura del Servicio de Salud Maule con PostgreSQL.
