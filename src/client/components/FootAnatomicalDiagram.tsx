import React from 'react';
import { Trash2 } from 'lucide-react';
import { FootLesionMarker } from '../../shared/types';

export function FootAnatomicalDiagram({
  lesions,
  interactive = false,
  selectedFindingType,
  onAddMarker,
  onRemoveMarker,
}: {
  lesions: FootLesionMarker[];
  interactive?: boolean;
  selectedFindingType?: FootLesionMarker['findingType'];
  onAddMarker?: (foot: 'left' | 'right', x: number, y: number) => void;
  onRemoveMarker?: (markerId: string) => void;
}) {
  const handleFootClick = (foot: 'left' | 'right', e: React.MouseEvent<SVGSVGElement>) => {
    if (!interactive || !onAddMarker) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(5, Math.min(95, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
    const y = Math.max(5, Math.min(95, Math.round(((e.clientY - rect.top) / rect.height) * 100)));
    onAddMarker(foot, x, y);
  };

  const markerColor = (findingType: FootLesionMarker['findingType']) => {
    if (findingType === 'Úlcera activa') return '#dc2626';
    if (findingType === 'Alteración sensibilidad') return '#7c3aed';
    if (findingType === 'Deformidad') return '#0284c7';
    if (findingType === 'Cicatriz') return '#64748b';
    return '#d97706';
  };

  const renderFootSvg = (foot: 'left' | 'right', label: string) => {
    const footLesions = lesions.filter((l) => l.foot === foot);
    const isLeft = foot === 'left';
    return (
      <div className="flex flex-col items-center">
        <span className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">{label}</span>
        <div className="relative w-36 h-64 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-2 flex items-center justify-center">
          <svg
            viewBox="0 0 120 220"
            className={`w-full h-full ${interactive ? 'cursor-crosshair' : ''}`}
            onClick={(e) => handleFootClick(foot, e)}
            role="img"
            aria-label={`Esquema anatómico ${label}`}
          >
            {/* Plantar foot silhouette */}
            <g transform={isLeft ? '' : 'translate(120, 0) scale(-1, 1)'}>
              <ellipse cx="32" cy="24" rx="9" ry="13" className="fill-rose-50 dark:fill-rose-950/50 stroke-rose-700/60 dark:stroke-rose-400/50" strokeWidth="1.5" />
              <ellipse cx="50" cy="22" rx="6" ry="10" className="fill-rose-50 dark:fill-rose-950/50 stroke-rose-700/60 dark:stroke-rose-400/50" strokeWidth="1.5" />
              <ellipse cx="64" cy="26" rx="5.5" ry="9" className="fill-rose-50 dark:fill-rose-950/50 stroke-rose-700/60 dark:stroke-rose-400/50" strokeWidth="1.5" />
              <ellipse cx="77" cy="33" rx="5" ry="8" className="fill-rose-50 dark:fill-rose-950/50 stroke-rose-700/60 dark:stroke-rose-400/50" strokeWidth="1.5" />
              <ellipse cx="88" cy="43" rx="4.5" ry="7" className="fill-rose-50 dark:fill-rose-950/50 stroke-rose-700/60 dark:stroke-rose-400/50" strokeWidth="1.5" />
              <path
                d="M25 50 C20 72, 26 96, 33 122 C37 142, 32 165, 34 184 C36 202, 52 208, 66 204 C82 199, 86 180, 84 158 C82 135, 92 104, 94 74 C95 56, 82 44, 60 42 C42 40, 29 42, 25 50 Z"
                className="fill-rose-50/70 dark:fill-rose-950/30 stroke-rose-700/70 dark:stroke-rose-400/60"
                strokeWidth="1.8"
              />
              {/* Anatomical plantar points (1st/3rd/5th MTT heads & heel) */}
              <circle cx="36" cy="64" r="2" className="fill-slate-400/60" />
              <circle cx="62" cy="64" r="2" className="fill-slate-400/60" />
              <circle cx="80" cy="70" r="2" className="fill-slate-400/60" />
              <circle cx="58" cy="182" r="2" className="fill-slate-400/60" />
            </g>

            {/* Plotted clinical lesion markers */}
            {footLesions.map((m) => {
              const cx = (m.x / 100) * 120;
              const cy = (m.y / 100) * 220;
              const color = markerColor(m.findingType);
              return (
                <g key={m.id}>
                  <circle cx={cx} cy={cy} r="7" fill={color} fillOpacity="0.25" stroke={color} strokeWidth="1.5" />
                  <circle cx={cx} cy={cy} r="3" fill={color} />
                </g>
              );
            })}
          </svg>
        </div>
        {interactive && (
          <span className="text-[11px] text-slate-500 mt-1.5 text-center">
            Clic en esquema para marcar{selectedFindingType ? `: ${selectedFindingType}` : ''}
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-center gap-6">
        {renderFootSvg('right', 'Pie Derecho (Plantar)')}
        {renderFootSvg('left', 'Pie Izquierdo (Plantar)')}
      </div>
      {lesions.length > 0 && (
        <div className="space-y-1.5 text-xs">
          {lesions.map((l) => (
            <div
              key={l.id}
              className="flex items-start justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: markerColor(l.findingType) }}
                  />
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {l.findingType} ({l.foot === 'left' ? 'Pie Izq.' : 'Pie Der.'})
                  </span>
                  <span className="text-slate-500">· {l.zone}</span>
                </div>
                <p className="text-slate-600 dark:text-slate-400 mt-0.5">{l.notes}</p>
              </div>
              {interactive && onRemoveMarker && (
                <button
                  type="button"
                  onClick={() => onRemoveMarker(l.id)}
                  aria-label={`Eliminar hallazgo ${l.findingType}`}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
