import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw, Tag, Eye, EyeOff, AlertTriangle } from 'lucide-react';
import type { Qsar3DConformer } from '../../server/qsar/types';

interface Molecule3DViewerProps {
  conformer?: Qsar3DConformer;
  compoundName: string;
  heightClass?: string;
  loading?: boolean;
}

export const Molecule3DViewer: React.FC<Molecule3DViewerProps> = ({
  conformer,
  compoundName,
  heightClass = 'h-[215px]',
  loading = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<any>(null);
  const [showHydrogens, setShowHydrogens] = useState(true);
  const [showLabels, setShowLabels] = useState(false);
  const [hoveredAtom, setHoveredAtom] = useState<string>('');
  const [webglError, setWebglError] = useState<string>('');

  const applyMoleculeStyle = (viewer: any, includeH: boolean, labelsOn: boolean) => {
    if (!viewer) return;
    viewer.removeAllLabels();
    viewer.setStyle({}, {});
    const sel = includeH ? {} : { elem: { $ne: 'H' } };
    viewer.setStyle(sel, {
      stick: { radius: 0.14, colorscheme: 'Jmol' },
      sphere: { scale: 0.27, colorscheme: 'Jmol' },
    });

    if (labelsOn) {
      const model = viewer.getModel();
      const atoms = model?.selectedAtoms(includeH ? {} : { elem: { $ne: 'H' } }) || [];
      for (const a of atoms) {
        if (a.elem && a.elem !== 'H') {
          viewer.addLabel(`${a.elem}${a.serial}`, {
            position: { x: a.x, y: a.y, z: a.z },
            fontSize: 10,
            fontColor: '#0c2235',
            backgroundColor: 'rgba(255,255,255,0.85)',
            backgroundOpacity: 0.85,
            borderThickness: 0.5,
            borderColor: '#bedbe4',
            inFront: true,
          });
        }
      }
    }
    viewer.render();
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container || conformer?.status !== 'generated' || !conformer.molblock_3d) {
      return;
    }

    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;
    setWebglError('');
    setHoveredAtom('');

    import('3dmol')
      .then((mod) => {
        if (cancelled || !containerRef.current) return;
        const $3Dmol = (mod as any).createViewer
          ? mod
          : (mod as any).default?.createViewer
          ? (mod as any).default
          : (window as any).$3Dmol;
        if (!$3Dmol?.createViewer) {
          setWebglError('3Dmol.js WebGL renderer failed to initialize.');
          return;
        }

        containerRef.current.innerHTML = '';
        const viewer = $3Dmol.createViewer(containerRef.current, {
          backgroundColor: '0xffffff',
          antialias: true,
        });
        viewerRef.current = viewer;

        viewer.addModel(conformer.molblock_3d, 'sdf');
        viewer.setHoverable(
          {},
          true,
          (atom: any) => {
            if (atom?.elem) {
              setHoveredAtom(`${atom.elem}#${atom.serial} (${Number(atom.x).toFixed(2)}, ${Number(atom.y).toFixed(2)}, ${Number(atom.z).toFixed(2)} Å)`);
            }
          },
          () => setHoveredAtom('')
        );

        applyMoleculeStyle(viewer, showHydrogens, showLabels);
        viewer.zoomTo();
        viewer.render();

        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(() => {
            try {
              viewer.resize();
              viewer.render();
            } catch {
              // ignore transient unmount resize
            }
          });
          resizeObserver.observe(containerRef.current);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setWebglError('Interactive 3D WebGL context unavailable in this browser.');
        }
      });

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      if (viewerRef.current) {
        try {
          viewerRef.current.clear();
        } catch {
          // ignore cleanup
        }
        viewerRef.current = null;
      }
      if (container) {
        container.innerHTML = '';
      }
    };
  }, [conformer?.status, conformer?.molblock_3d]);

  useEffect(() => {
    if (viewerRef.current) {
      applyMoleculeStyle(viewerRef.current, showHydrogens, showLabels);
    }
  }, [showHydrogens, showLabels]);

  if (loading || !conformer) {
    return (
      <div className={`w-full ${heightClass} bg-white rounded-lg border border-[#dcecf1] flex items-center justify-center p-3 text-center`}>
        <span className="text-[11.5px] text-[#537083]">Generating MMFF94 3D conformer...</span>
      </div>
    );
  }

  if (conformer.status !== 'generated' || !conformer.molblock_3d) {
    return (
      <div className={`w-full ${heightClass} bg-[#fafdfe] rounded-lg border border-amber-200/90 flex flex-col items-center justify-center p-4 text-center gap-1.5`}>
        <AlertTriangle className="w-4 h-4 text-amber-700" />
        <div className="text-[12px] font-semibold text-[#0c2235]">3D Conformer Unavailable</div>
        <p className="text-[11px] text-[#456377] leading-snug max-w-xs">
          {conformer.failure_reason || '3D coordinate generation failed for this molecular structure.'}
        </p>
      </div>
    );
  }

  if (webglError) {
    return (
      <div className={`w-full ${heightClass} bg-white rounded-lg border border-[#dcecf1] flex items-center justify-center p-4 text-center text-[11.5px] text-[#456377]`}>
        {webglError}
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <div className="relative w-full rounded-lg border border-[#dcecf1] bg-white overflow-hidden">
        <div
          ref={containerRef}
          className={`w-full ${heightClass} relative touch-none cursor-grab active:cursor-grabbing`}
          aria-label={`Interactive 3D molecular conformer of ${compoundName}`}
        />

        {/* Compact top-left interactive controls */}
        <div className="no-print absolute top-2 left-2 flex items-center gap-1 z-10">
          <button
            type="button"
            onClick={() => {
              if (viewerRef.current) {
                viewerRef.current.zoomTo();
                viewerRef.current.render();
              }
            }}
            className="glass-btn px-1.5 py-1 rounded text-[10.5px] inline-flex items-center gap-1 cursor-pointer"
            title="Reset 3D camera"
          >
            <RotateCcw className="w-3 h-3 text-[#0d7a7f]" />
            <span>Reset</span>
          </button>
          <button
            type="button"
            onClick={() => setShowHydrogens((v) => !v)}
            className={`px-1.5 py-1 rounded text-[10.5px] border inline-flex items-center gap-1 cursor-pointer transition-colors ${
              showHydrogens
                ? 'bg-[#e6f6f7] text-[#0c6b70] border-[#96d2d5]'
                : 'bg-white/90 text-[#456377] border-[#c8e2ea]'
            }`}
            title={showHydrogens ? 'Hide explicit hydrogens' : 'Show explicit hydrogens'}
          >
            {showHydrogens ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
            <span>H</span>
          </button>
          <button
            type="button"
            onClick={() => setShowLabels((v) => !v)}
            className={`px-1.5 py-1 rounded text-[10.5px] border inline-flex items-center gap-1 cursor-pointer transition-colors ${
              showLabels
                ? 'bg-[#0d7a7f] text-white border-[#0d7a7f]'
                : 'bg-white/90 text-[#456377] border-[#c8e2ea]'
            }`}
            title="Toggle heavy-atom labels"
          >
            <Tag className="w-3 h-3" />
            <span>Labels</span>
          </button>
        </div>

        {/* Atom hover coordinate telemetry */}
        {hoveredAtom && (
          <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-white/90 border border-[#c8e2ea] text-[10px] font-mono text-[#0c2235] z-10 pointer-events-none">
            {hoveredAtom}
          </div>
        )}
      </div>

      {/* Concise scientific 3D provenance caption */}
      <div className="flex items-center justify-between gap-2 text-[10.5px] text-[#4e6d80] px-0.5">
        <span>Drag rotate · Scroll/pinch zoom · Right-drag pan</span>
        {typeof conformer.energy_kcal_mol === 'number' && (
          <span className="font-mono text-[#0c6b70] font-medium shrink-0">
            MMFF94: {conformer.energy_kcal_mol} kcal/mol
          </span>
        )}
      </div>
    </div>
  );
};
