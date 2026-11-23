import React, { useRef, useState, useEffect, forwardRef, useImperativeHandle } from 'react';
import { Trash2, RefreshCw, CheckCircle2, Plus, Minus } from 'lucide-react';

interface ChemicalEditorProps {
  onTransferSmiles: (smiles: string) => void;
  currentSmiles?: string;
  isTransitioning?: boolean;
}

export interface ChemicalEditorHandle {
  transferSmiles: () => void;
}

export const ChemicalEditor = forwardRef<ChemicalEditorHandle, ChemicalEditorProps>(
  ({ onTransferSmiles, currentSmiles, isTransitioning = false }, ref) => {
    const iframeRef = useRef<HTMLIFrameElement>(null);
    const [editorReady, setEditorReady] = useState(false);
    const [currentDrawnSmiles, setCurrentDrawnSmiles] = useState<string>(currentSmiles || 'CC(=O)Oc1ccccc1C(=O)O');
    const [manualSmilesInput, setManualSmilesInput] = useState<string>('');
    const [copiedNotification, setCopiedNotification] = useState(false);
    const [emptyNotice, setEmptyNotice] = useState(false);
    const [canvasZoom, setCanvasZoom] = useState<number>(1);

    const onTransferSmilesRef = useRef(onTransferSmiles);
    onTransferSmilesRef.current = onTransferSmiles;

    const currentDrawnSmilesRef = useRef(currentDrawnSmiles);
    currentDrawnSmilesRef.current = currentDrawnSmiles;

    const initialSmilesRef = useRef(currentSmiles);
    const initialLoadSentRef = useRef(false);
    const notifyTimerRef = useRef<number | null>(null);

    const showNotification = () => {
      setEmptyNotice(false);
      setCopiedNotification(true);
      if (notifyTimerRef.current) window.clearTimeout(notifyTimerRef.current);
      notifyTimerRef.current = window.setTimeout(() => setCopiedNotification(false), 2200);
    };

    const showEmptyNotice = () => {
      setCopiedNotification(false);
      setEmptyNotice(true);
      if (notifyTimerRef.current) window.clearTimeout(notifyTimerRef.current);
      notifyTimerRef.current = window.setTimeout(() => setEmptyNotice(false), 2200);
    };

    useEffect(() => {
      const handleMessage = (event: MessageEvent) => {
        if (iframeRef.current?.contentWindow && event.source !== iframeRef.current.contentWindow) {
          return;
        }
        const data = event.data;
        if (!data || typeof data !== 'object') return;

        if (data.type === 'JSME_READY') {
          setEditorReady(true);
          if (!initialLoadSentRef.current && initialSmilesRef.current && iframeRef.current?.contentWindow) {
            initialLoadSentRef.current = true;
            iframeRef.current.contentWindow.postMessage(
              { type: 'LOAD_SMILES', smiles: initialSmilesRef.current },
              '*'
            );
          }
        } else if (data.type === 'JSME_STRUCTURE_CHANGED') {
          if (data.smiles !== undefined) {
            setCurrentDrawnSmiles(data.smiles);
          }
        } else if (data.type === 'JSME_ZOOM_CHANGED') {
          if (typeof data.scale === 'number' && Number.isFinite(data.scale)) {
            setCanvasZoom(data.scale);
          }
        } else if (data.type === 'SMILES_RESPONSE') {
          const liveSmiles = typeof data.smiles === 'string' ? data.smiles.trim() : '';
          if (liveSmiles) {
            setCurrentDrawnSmiles(liveSmiles);
            onTransferSmilesRef.current(liveSmiles);
            showNotification();
          } else {
            showEmptyNotice();
          }
        }
      };

      window.addEventListener('message', handleMessage);

      // Ping iframe once mounted in case JSME finished initializing before listener attached
      const pingTimer = window.setTimeout(() => {
        iframeRef.current?.contentWindow?.postMessage({ type: 'PING_READY' }, '*');
      }, 300);

      // Safety timeout: ensure loading overlay clears if iframe takes a moment
      const readyTimer = window.setTimeout(() => {
        setEditorReady(true);
      }, 4000);

      return () => {
        window.removeEventListener('message', handleMessage);
        window.clearTimeout(pingTimer);
        window.clearTimeout(readyTimer);
        if (notifyTimerRef.current) window.clearTimeout(notifyTimerRef.current);
      };
    }, []);

    const handleRequestTransfer = () => {
      if (iframeRef.current?.contentWindow) {
        iframeRef.current.contentWindow.postMessage({ type: 'GET_SMILES', requestId: Date.now() }, '*');
      } else if (currentDrawnSmilesRef.current) {
        onTransferSmilesRef.current(currentDrawnSmilesRef.current);
        showNotification();
      } else {
        showEmptyNotice();
      }
    };

    useImperativeHandle(ref, () => ({
      transferSmiles: handleRequestTransfer,
    }));

    const handleClear = () => {
      if (iframeRef.current?.contentWindow) {
        iframeRef.current.contentWindow.postMessage({ type: 'CLEAR' }, '*');
      }
      setCurrentDrawnSmiles('');
      setManualSmilesInput('');
      setCanvasZoom(1);
    };

    const handleZoomIn = () => {
      iframeRef.current?.contentWindow?.postMessage({ type: 'ZOOM_IN' }, '*');
    };

    const handleZoomOut = () => {
      iframeRef.current?.contentWindow?.postMessage({ type: 'ZOOM_OUT' }, '*');
    };

    const handleZoomReset = () => {
      iframeRef.current?.contentWindow?.postMessage({ type: 'ZOOM_RESET' }, '*');
    };

    const handleLoadStructure = (smiles: string) => {
      const cleanSmiles = smiles.trim().split(/\s+/)[0];
      if (!cleanSmiles) return;
      setCurrentDrawnSmiles(cleanSmiles);
      if (iframeRef.current?.contentWindow) {
        iframeRef.current.contentWindow.postMessage({ type: 'LOAD_SMILES', smiles: cleanSmiles }, '*');
      }
    };

    const handleManualLoadSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      if (manualSmilesInput.trim()) {
        handleLoadStructure(manualSmilesInput.trim());
        setManualSmilesInput('');
      }
    };

    return (
      <div className="glass-panel rounded-2xl overflow-hidden flex flex-col h-full">
        {/* Editor Header Bar */}
        <div className="glass-toolbar flex items-center justify-between h-12 px-4 border-b border-[#c8e2ea] text-xs font-sans">
          <span className="font-bold text-[15px] text-[#0c2235] font-sans tracking-tight">
            Chemical Structure Editor
          </span>

          <button
            type="button"
            onClick={handleClear}
            className="glass-btn h-8 px-3.5 text-[12.5px] font-medium hover:text-rose-700 hover:border-rose-300/80 rounded-lg inline-flex items-center gap-1.5 font-sans cursor-pointer"
            title="Clear drawing canvas"
          >
            <Trash2 className="w-3.5 h-3.5 text-[#3e5c70]" />
            <span>Clear</span>
          </button>
        </div>

        {/* Quick SMILES Bar inside editor */}
        <div className="px-4 py-2.5 bg-white/35 border-b border-[#cfe4eb] flex items-center justify-between text-xs gap-3 font-sans flex-wrap">
          <form onSubmit={handleManualLoadSubmit} className="flex items-center gap-2 flex-1 min-w-[200px] max-w-sm">
            <input
              type="text"
              value={manualSmilesInput}
              onChange={(e) => setManualSmilesInput(e.target.value)}
              placeholder="Load SMILES into editor..."
              className="h-8.5 px-3 text-[12.5px] font-mono placeholder:font-sans border border-[#bddae3] rounded-lg bg-white/95 text-[#0c2235] placeholder:text-[#7390a3] w-full focus:outline-none focus:border-[#0d7a7f] focus:ring-1 focus:ring-[#0d7a7f]/25 shadow-2xs"
            />
            <button
              type="submit"
              className="glass-btn-teal h-8.5 px-3.5 text-[12.5px] rounded-lg font-semibold shrink-0 font-sans cursor-pointer"
            >
              Load
            </button>
          </form>

          {currentDrawnSmiles && (
            <div className="text-[12px] text-[#4c6b7e] font-sans truncate max-w-xs" title={currentDrawnSmiles}>
              Current: <span className="text-[#0c2235] font-medium font-mono">{currentDrawnSmiles}</span>
            </div>
          )}
        </div>

        {/* Inset Frosted Frame around Main 2D Drawing Iframe (preserves fixed toolbars & canvas zoom without clipping) */}
        <div className="p-3 pt-2.5 flex-1 flex flex-col min-h-0">
          <div className="relative flex-1 min-h-[260px] sm:min-h-[280px] lg:min-h-[300px] bg-white rounded-lg border border-[#bddae2] overflow-hidden shadow-[inset_0_1px_2px_rgba(14,68,86,0.04)]">
            <iframe
              ref={iframeRef}
              src="/jsme.html"
              title="JSME Molecular Structure Editor"
              onLoad={() => iframeRef.current?.contentWindow?.postMessage({ type: 'PING_READY' }, '*')}
              className={`absolute inset-0 w-full h-full border-0 bg-white ${
                isTransitioning ? 'pointer-events-none' : 'pointer-events-auto'
              }`}
            />

            {/* Fixed Canvas-Only Zoom Controls (- | 100% | +) */}
            <div
              className="absolute bottom-7 right-3 z-10 flex items-center bg-white/96 backdrop-blur-sm border border-[#bedbe4] rounded-lg shadow-[0_4px_14px_-2px_rgba(14,68,86,0.16)] overflow-hidden select-none"
              role="group"
              aria-label="Drawing canvas zoom controls"
            >
              <button
                type="button"
                onClick={handleZoomOut}
                disabled={canvasZoom <= 0.4}
                className="w-8 h-8 flex items-center justify-center text-[#2e4b5f] hover:bg-[#edf7f9] hover:text-[#0c2235] disabled:opacity-35 disabled:hover:bg-transparent transition-colors cursor-pointer"
                title="Zoom out drawing canvas"
                aria-label="Zoom out drawing canvas"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleZoomReset}
                className="px-2.5 h-8 text-[12px] font-medium text-[#0c2235] hover:text-[#0d7a7f] hover:bg-[#f2f9fa] border-x border-[#cfe3e9] transition-colors cursor-pointer min-w-[48px] text-center"
                title="Reset canvas zoom to 100%"
              >
                {Math.round(canvasZoom * 100)}%
              </button>
              <button
                type="button"
                onClick={handleZoomIn}
                disabled={canvasZoom >= 3.0}
                className="w-8 h-8 flex items-center justify-center text-[#2e4b5f] hover:bg-[#edf7f9] hover:text-[#0c2235] disabled:opacity-35 disabled:hover:bg-transparent transition-colors cursor-pointer"
                title="Zoom in drawing canvas"
                aria-label="Zoom in drawing canvas"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            {!editorReady && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-white/85 backdrop-blur-xs z-20">
                <RefreshCw className="w-5 h-5 text-[#0d7a7f] animate-spin mb-2" />
                <span className="text-xs text-[#2e4b5f]">Initializing chemical drawing engine...</span>
              </div>
            )}

            {copiedNotification && (
              <div className="absolute top-2.5 right-2.5 bg-[#0d7a7f]/95 backdrop-blur-sm text-white text-[11px] px-3 py-1.5 rounded-lg shadow-sm flex items-center gap-1.5 z-30 transition-all">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Transferred SMILES to input list
              </div>
            )}

            {emptyNotice && (
              <div className="absolute top-2.5 right-2.5 bg-amber-700/95 backdrop-blur-sm text-white text-[11px] px-3 py-1.5 rounded-lg shadow-sm z-30 transition-all">
                Draw or load a structure first
              </div>
            )}
          </div>
        </div>

        {/* Editor Quick Templates Footer */}
        <div className="glass-toolbar px-4 py-1.5 border-t border-[#c8e2ea] flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-[11px] text-[#4c6b7e] mr-1 font-medium font-sans">Templates:</span>
          {[
            { label: 'Benzene', smiles: 'c1ccccc1', title: 'Benzene ring' },
            { label: 'Cyclohexane', smiles: 'C1CCCCC1', title: 'Cyclohexane' },
            { label: 'Pyridine', smiles: 'c1ccncc1', title: 'Pyridine' },
            { label: 'Indole', smiles: 'c1ccc2[nH]ccc2c1', title: 'Indole core' },
            { label: 'Phenol', smiles: 'c1ccccc1O', title: 'Phenol' },
            { label: '-COOH', smiles: 'CC(=O)O', title: 'Carboxylic acid' },
            { label: '-CONH2', smiles: 'CC(=O)N', title: 'Amide' },
            { label: '-SO2NH2', smiles: 'CS(=O)(=O)N', title: 'Sulfonamide' },
            { label: '-CF3', smiles: 'c1ccc(C(F)(F)F)cc1', title: 'Trifluoromethylbenzene' },
          ].map((tpl) => (
            <button
              key={tpl.label}
              type="button"
              onClick={() => handleLoadStructure(tpl.smiles)}
              className="px-2 py-0.5 text-[10.5px] bg-white/88 hover:bg-white hover:border-[#0d7a7f]/65 text-[#173347] hover:text-[#0d7a7f] border border-[#c0dbe3] rounded-md font-sans cursor-pointer transition-colors"
              title={tpl.title}
            >
              {tpl.label}
            </button>
          ))}
        </div>
      </div>
    );
  }
);

ChemicalEditor.displayName = 'ChemicalEditor';
