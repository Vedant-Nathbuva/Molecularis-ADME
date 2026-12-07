import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  EDITOR_PALETTE_ELEMENTS,
  attachRing3D,
  canPreviewBondMutation,
  changeAtomElement,
  cloneGraph,
  connectOrCycleBond,
  cycleBondOrderById,
  deleteAtomFromGraph,
  deleteBondFromGraph,
  getElementSpec,
  measureAngleDeg,
  measureDihedralDeg,
  measureDistance,
  placeFloatingAtom,
  setAtomFormalCharge,
  setBondAngleDeg,
  setBondLength,
  setDihedralAngleDeg,
  sproutNewAtom,
  sproutNewAtomAtPosition,
} from '../lib/chem3d';
import type { Atom3D, Bond3D, MolecularProfileData } from '../types';

export type EditorToolMode = 'select' | 'build' | 'drag' | 'erase';

export interface Molecular3DEditorHandle {
  loadSmiles: (smiles: string, name?: string) => Promise<void>;
  getCurrentSmiles: () => string;
  transferSmiles: () => void;
}

interface Molecular3DEditorProps {
  onTransferSmiles: (smilesEntry: string) => void;
  onProfileChange?: (profile: MolecularProfileData | null) => void;
  onImportBatchSmiles?: (entries: Array<{ name: string; smiles: string }>) => void;
  highlightAtomIndices?: number[];
  highlightBondIndices?: number[];
  initialSmiles?: string;
}

interface LabelOverlayItem {
  id: number;
  text: string;
  x: number;
  y: number;
}

interface BondMeshEntry {
  bondId: number;
  a: number;
  b: number;
  order: 1 | 2 | 3;
  offset: number;
  rad: number;
  mesh: THREE.Mesh;
}

const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _perp = new THREE.Vector3();
const _fallback = new THREE.Vector3(1, 0, 0);
const _quat = new THREE.Quaternion();
const _qYaw = new THREE.Quaternion();
const _qPitch = new THREE.Quaternion();
const _axisY = new THREE.Vector3(0, 1, 0);
const _axisX = new THREE.Vector3(1, 0, 0);
const _zNormal = new THREE.Vector3(0, 0, 1);
const _tmpWorldPos = new THREE.Vector3();
const EMPTY_INDICES: number[] = [];

const PRESET_3D_STRUCTURES = [
  { name: 'Aspirin', smiles: 'CC(=O)Oc1ccccc1C(=O)O' },
  { name: 'Ibuprofen', smiles: 'CC(C)Cc1ccc(C(C)C(=O)O)cc1' },
  { name: 'Caffeine', smiles: 'Cn1c(=O)c2c(ncn2C)n(C)c1=O' },
  { name: 'Diazepam', smiles: 'CN1C(=O)CN=C(c2ccccc2)c2cc(Cl)ccc21' },
  {
    name: 'Atorvastatin',
    smiles: 'CC(C)c1c(C(=O)Nc2ccccc2)c(-c2ccccc2)c(-c2ccc(F)cc2)n1CC[C@@H](O)C[C@@H](O)CC(=O)O',
  },
  { name: 'Cisplatin', smiles: 'N[Pt](N)(Cl)Cl' },
];

function detectSoftwareGl(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const Molecular3DEditor = React.memo(
  forwardRef<Molecular3DEditorHandle, Molecular3DEditorProps>(
  (
    {
      onTransferSmiles,
      onProfileChange,
      onImportBatchSmiles,
      highlightAtomIndices = EMPTY_INDICES,
      highlightBondIndices = EMPTY_INDICES,
      initialSmiles = 'CC(=O)Oc1ccccc1C(=O)O',
    },
    ref
  ) => {
    const mountRef = useRef<HTMLDivElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const [atoms, setAtoms] = useState<Atom3D[]>([]);
    const [bonds, setBonds] = useState<Bond3D[]>([]);
    const [profile, setProfile] = useState<MolecularProfileData | null>(null);

    const [undoStack, setUndoStack] = useState<Array<{ atoms: Atom3D[]; bonds: Bond3D[] }>>([]);
    const [redoStack, setRedoStack] = useState<Array<{ atoms: Atom3D[]; bonds: Bond3D[] }>>([]);

    const [toolMode, setToolMode] = useState<EditorToolMode>('build');
    const [selectedElement, setSelectedElement] = useState<string>('C');
    const [activeTemplate, setActiveTemplate] = useState<
      'benzene' | 'cyclohexane' | 'cyclopentane' | null
    >(null);
    const [selectedBondOrder, setSelectedBondOrder] = useState<1 | 2 | 3>(1);
    const [renderStyle, setRenderStyle] = useState<'ball_stick' | 'spacefill'>('ball_stick');
    const [showHydrogens, setShowHydrogens] = useState<boolean>(true);
    const [showLabels, setShowLabels] = useState<boolean>(false);
    const [selectedAtomIds, setSelectedAtomIds] = useState<number[]>([]);
    const [selectedBondId, setSelectedBondId] = useState<number | null>(null);
    const [bondStartAtomId, setBondStartAtomId] = useState<number | null>(null);

    const [smilesBar, setSmilesBar] = useState<string>(initialSmiles);
    const [isBusy, setIsBusy] = useState<boolean>(false);
    const [isOptimizing, setIsOptimizing] = useState<boolean>(false);
    const [statusError, setStatusError] = useState<string | null>(null);
    const [statusNotice, setStatusNotice] = useState<string | null>(null);
    const [labelOverlays, setLabelOverlays] = useState<LabelOverlayItem[]>([]);

    const stateRef = useRef({
      atoms,
      bonds,
      toolMode,
      selectedElement,
      activeTemplate,
      selectedBondOrder,
      showHydrogens,
      showLabels,
      bondStartAtomId,
      renderStyle,
    });
    stateRef.current = {
      atoms,
      bonds,
      toolMode,
      selectedElement,
      activeTemplate,
      selectedBondOrder,
      showHydrogens,
      showLabels,
      bondStartAtomId,
      renderStyle,
    };

    const threeRef = useRef<{
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      renderer: THREE.WebGLRenderer;
      moleculeGroup: THREE.Group;
      atomMeshes: Map<number, THREE.Mesh>;
      haloMeshes: Map<number, THREE.Mesh>;
      bondMeshes: BondMeshEntry[];
      previewBondMesh: THREE.Mesh;
      sphereGeo: THREE.SphereGeometry;
      cylGeo: THREE.CylinderGeometry;
      matCache: Map<string, THREE.Material>;
      updatePositionsInPlace: (curAtoms: Atom3D[], curBonds: Bond3D[]) => void;
      requestRender: () => void;
      fitCamera: (resetRot?: boolean) => void;
    } | null>(null);

    const syncTimerRef = useRef<number | null>(null);

    const pushUndoSnapshot = useCallback((currAtoms: Atom3D[], currBonds: Bond3D[]) => {
      setUndoStack((prev) => [...prev.slice(-39), cloneGraph(currAtoms, currBonds)]);
      setRedoStack([]);
    }, []);

    const syncGraphWithBackend = useCallback(
      async (nextAtoms: Atom3D[], nextBonds: Bond3D[], customName?: string) => {
        if (nextAtoms.length === 0) {
          setProfile(null);
          onProfileChange?.(null);
          setStatusError(null);
          return;
        }
        try {
          const res = await fetch('/api/molecule/from-graph', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ atoms: nextAtoms, bonds: nextBonds, name: customName }),
          });
          const data = await res.json();
          if (!res.ok || !data.success) {
            setStatusNotice(data.error || 'Open or unusual valence in current structure.');
            return;
          }
          setStatusError(null);
          setStatusNotice(null);
          setProfile(data.profile);
          onProfileChange?.(data.profile);
          setSmilesBar(data.profile.canonicalSmiles);
        } catch {
          setStatusNotice('Chemistry validation unavailable.');
        }
      },
      [onProfileChange]
    );

    const scheduleGraphSync = useCallback(
      (nextAtoms: Atom3D[], nextBonds: Bond3D[], delayMs = 200) => {
        if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = window.setTimeout(() => {
          syncGraphWithBackend(nextAtoms, nextBonds);
        }, delayMs);
      },
      [syncGraphWithBackend]
    );

    const applyGraphMutation = useCallback(
      (nextAtoms: Atom3D[], nextBonds: Bond3D[], recordUndo = true) => {
        if (recordUndo) {
          pushUndoSnapshot(stateRef.current.atoms, stateRef.current.bonds);
        }
        stateRef.current.atoms = nextAtoms;
        stateRef.current.bonds = nextBonds;
        setAtoms(nextAtoms);
        setBonds(nextBonds);
        scheduleGraphSync(nextAtoms, nextBonds);
      },
      [pushUndoSnapshot, scheduleGraphSync]
    );

    const loadInputInto3D = useCallback(
      async (payload: { smiles?: string; molOrSdf?: string; name?: string }) => {
        setIsBusy(true);
        setStatusError(null);
        setStatusNotice(null);
        try {
          const res = await fetch('/api/molecule/from-input', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          const data = await res.json();
          if (!res.ok || !data.success) {
            setStatusError(data.error || 'Failed to load 3D structure.');
            return;
          }
          const prof: MolecularProfileData = data.profile;
          if (stateRef.current.atoms.length > 0) {
            pushUndoSnapshot(stateRef.current.atoms, stateRef.current.bonds);
          }
          stateRef.current.atoms = prof.atoms3d;
          stateRef.current.bonds = prof.bonds3d;
          setAtoms(prof.atoms3d);
          setBonds(prof.bonds3d);
          setProfile(prof);
          onProfileChange?.(prof);
          setSmilesBar(prof.canonicalSmiles);
          setSelectedAtomIds([]);
          setSelectedBondId(null);
          setBondStartAtomId(null);
          if (Array.isArray(data.importedEntries) && data.importedEntries.length > 1 && onImportBatchSmiles) {
            onImportBatchSmiles(data.importedEntries);
            setStatusNotice(`Imported ${data.importedEntries.length} structures from SDF.`);
          }
          window.requestAnimationFrame(() => threeRef.current?.fitCamera(true));
        } catch (err: any) {
          setStatusError(err?.message || '3D molecule loading failed.');
        } finally {
          setIsBusy(false);
        }
      },
      [onImportBatchSmiles, onProfileChange, pushUndoSnapshot]
    );

    useEffect(() => {
      if (initialSmiles.trim()) {
        loadInputInto3D({ smiles: initialSmiles.trim(), name: 'Aspirin' });
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        loadSmiles: async (smiles: string, name?: string) => {
          await loadInputInto3D({ smiles, name });
        },
        getCurrentSmiles: () => profile?.canonicalSmiles || smilesBar.trim(),
        transferSmiles: () => {
          const smi = profile?.canonicalSmiles || smilesBar.trim();
          if (!smi) return;
          const label = profile?.compoundName && profile.compoundName !== smi ? ` ${profile.compoundName}` : '';
          onTransferSmiles(`${smi}${label}`);
        },
      }),
      [loadInputInto3D, onTransferSmiles, profile, smilesBar]
    );

    const handleUndo = useCallback(() => {
      if (undoStack.length === 0) return;
      const prev = undoStack[undoStack.length - 1];
      setUndoStack((s) => s.slice(0, -1));
      setRedoStack((s) => [...s, cloneGraph(stateRef.current.atoms, stateRef.current.bonds)]);
      stateRef.current.atoms = prev.atoms;
      stateRef.current.bonds = prev.bonds;
      setAtoms(prev.atoms);
      setBonds(prev.bonds);
      setSelectedAtomIds([]);
      setSelectedBondId(null);
      scheduleGraphSync(prev.atoms, prev.bonds);
    }, [scheduleGraphSync, undoStack]);

    const handleRedo = useCallback(() => {
      if (redoStack.length === 0) return;
      const next = redoStack[redoStack.length - 1];
      setRedoStack((s) => s.slice(0, -1));
      setUndoStack((s) => [...s, cloneGraph(stateRef.current.atoms, stateRef.current.bonds)]);
      stateRef.current.atoms = next.atoms;
      stateRef.current.bonds = next.bonds;
      setAtoms(next.atoms);
      setBonds(next.bonds);
      setSelectedAtomIds([]);
      setSelectedBondId(null);
      scheduleGraphSync(next.atoms, next.bonds);
    }, [redoStack, scheduleGraphSync]);

    // Initialize Three.js WebGL scene once with molecule-only rotation & cached GPU assets
    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = detectSoftwareGl();
      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: !isSoftwareGl,
          alpha: false,
          powerPreference: 'high-performance',
        });
      } catch {
        setStatusError('WebGL2 could not be initialized on this device.');
        return;
      }

      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.06;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.setClearColor(0xf4fafc, 1);

      const width = container.clientWidth || 560;
      const height = container.clientHeight || 360;
      renderer.setSize(width, height);
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.touchAction = 'none';
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0xf4fafc);

      const camera = new THREE.PerspectiveCamera(40, width / Math.max(1, height), 0.1, 200);
      camera.position.set(0, 0, 11.5);
      camera.lookAt(0, 0, 0);

      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTexture;
      pmrem.dispose();

      const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.35);
      keyLight.position.set(8, 10, 9);
      scene.add(keyLight);

      const hemiLight = new THREE.HemisphereLight(0xe4f8fc, 0x8eb9c7, 0.85);
      scene.add(hemiLight);

      const rimLight = new THREE.DirectionalLight(0x0d7a7f, 0.52);
      rimLight.position.set(-8, -5, -7);
      scene.add(rimLight);

      const moleculeGroup = new THREE.Group();
      scene.add(moleculeGroup);

      const sphereGeo = new THREE.SphereGeometry(1, 24, 18);
      const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 14, 1);
      const matCache = new Map<string, THREE.Material>();

      const previewMat = new THREE.MeshStandardMaterial({
        color: 0x0d7a7f,
        transparent: true,
        opacity: 0.72,
        roughness: 0.3,
      });
      const previewBondMesh = new THREE.Mesh(cylGeo, previewMat);
      previewBondMesh.visible = false;
      moleculeGroup.add(previewBondMesh);

      const atomMeshes = new Map<number, THREE.Mesh>();
      const haloMeshes = new Map<number, THREE.Mesh>();
      const bondMeshes: BondMeshEntry[] = [];

      const updateProjectedLabels = () => {
        if (!stateRef.current.showLabels) {
          setLabelOverlays((prev) => (prev.length === 0 ? prev : []));
          return;
        }
        const cw = renderer.domElement.clientWidth;
        const ch = renderer.domElement.clientHeight;
        const proj = new THREE.Vector3();
        moleculeGroup.updateMatrixWorld();
        const next: LabelOverlayItem[] = [];
        for (const a of stateRef.current.atoms) {
          if (!stateRef.current.showHydrogens && a.element === 'H') continue;
          proj.set(a.x, a.y, a.z).applyMatrix4(moleculeGroup.matrixWorld).project(camera);
          if (proj.z > 1 || proj.z < -1) continue;
          next.push({
            id: a.id,
            text: `${a.element}${a.id + 1}`,
            x: (proj.x * 0.5 + 0.5) * cw,
            y: (-proj.y * 0.5 + 0.5) * ch,
          });
        }
        setLabelOverlays(next);
      };

      let rafId = 0;
      let disposed = false;
      let renderBusy = false;
      let renderDirty = false;
      let velX = 0;
      let velY = 0;
      let pointerAction: 'none' | 'rotate' | 'pan' | 'dragAtom' | 'buildDrag' = 'none';

      const afterDraw = (cb: () => void) => {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            window.setTimeout(cb, 24);
          }
        };
        window.setTimeout(poll, 5);
      };

      const requestRender = () => {
        if (disposed) return;
        if (renderBusy) {
          renderDirty = true;
          return;
        }
        renderBusy = true;
        rafId = window.requestAnimationFrame(() => {
          if (disposed) return;
          renderDirty = false;

          if (!isSoftwareGl && pointerAction === 'none' && (Math.abs(velX) > 1e-4 || Math.abs(velY) > 1e-4)) {
            _qYaw.setFromAxisAngle(_axisY, velX);
            _qPitch.setFromAxisAngle(_axisX, velY);
            moleculeGroup.quaternion.premultiply(_qYaw).premultiply(_qPitch).normalize();
            velX *= 0.85;
            velY *= 0.85;
            renderDirty = true;
          } else if (pointerAction === 'none') {
            velX = 0;
            velY = 0;
          }

          renderer.render(scene, camera);
          if (stateRef.current.showLabels) {
            updateProjectedLabels();
          }

          const done = () => {
            renderBusy = false;
            if (renderDirty && !disposed) requestRender();
          };
          if (isSoftwareGl) afterDraw(done);
          else done();
        });
      };

      const updatePositionsInPlace = (curAtoms: Atom3D[], _curBonds: Bond3D[]) => {
        const atomById = new Map<number, Atom3D>();
        for (const a of curAtoms) {
          atomById.set(a.id, a);
          const mesh = atomMeshes.get(a.id);
          if (mesh) mesh.position.set(a.x, a.y, a.z);
          const halo = haloMeshes.get(a.id);
          if (halo) halo.position.set(a.x, a.y, a.z);
        }
        for (const entry of bondMeshes) {
          const a = atomById.get(entry.a);
          const b = atomById.get(entry.b);
          if (!a || !b) continue;
          _vecA.set(a.x, a.y, a.z);
          _vecB.set(b.x, b.y, b.z);
          _dir.subVectors(_vecB, _vecA);
          const len = _dir.length();
          if (len < 1e-4) continue;
          _dir.divideScalar(len);
          _mid.addVectors(_vecA, _vecB).multiplyScalar(0.5);
          _quat.setFromUnitVectors(_up, _dir);

          if (entry.order === 1) {
            entry.mesh.position.copy(_mid);
          } else {
            _perp.crossVectors(_dir, _up);
            if (_perp.lengthSq() < 1e-4) _perp.crossVectors(_dir, _fallback);
            _perp.normalize();
            entry.mesh.position.copy(_mid).addScaledVector(_perp, entry.offset);
          }
          entry.mesh.quaternion.copy(_quat);
          entry.mesh.scale.set(entry.rad, len, entry.rad);
        }
        requestRender();
      };

      const fitCamera = (resetRot = false) => {
        if (resetRot) {
          moleculeGroup.quaternion.identity();
          moleculeGroup.position.set(0, 0, 0);
          velX = 0;
          velY = 0;
        }
        previewBondMesh.visible = false;
        moleculeGroup.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(moleculeGroup);
        if (box.isEmpty()) {
          camera.position.set(0, 0, 10.5);
          camera.lookAt(0, 0, 0);
          requestRender();
          return;
        }
        const size = new THREE.Vector3();
        box.getSize(size);
        const maxDim = Math.max(size.x, size.y, size.z, 2.6);
        const dist = (maxDim / (2 * Math.tan((camera.fov * Math.PI) / 360))) * 1.48;
        camera.position.set(0, 0, Math.max(3.8, Math.min(48, dist)));
        camera.lookAt(0, 0, 0);
        requestRender();
      };

      const raycaster = new THREE.Raycaster();
      const pointerNdc = new THREE.Vector2();
      const dragPlane = new THREE.Plane();
      const dragWorldPt = new THREE.Vector3();
      const dragLocalPt = new THREE.Vector3();

      let activeAtomId: number | null = null;
      let pointerDownPos = { x: 0, y: 0 };
      let lastPos = { x: 0, y: 0 };
      let hasMoved = false;

      const getPointerNdc = (ev: PointerEvent) => {
        const rect = renderer.domElement.getBoundingClientRect();
        pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      };

      const setPreviewCylinder = (
        localA: THREE.Vector3,
        localB: THREE.Vector3,
        snappedToAtom = false,
        isValid = true
      ) => {
        _dir.subVectors(localB, localA);
        const len = _dir.length();
        if (len < 0.05) {
          previewBondMesh.visible = false;
          return;
        }
        _dir.divideScalar(len);
        _mid.addVectors(localA, localB).multiplyScalar(0.5);
        _quat.setFromUnitVectors(_up, _dir);
        previewMat.color.setHex(!isValid ? 0xe11d48 : snappedToAtom ? 0x0d7a7f : 0x0284c7);
        previewBondMesh.position.copy(_mid);
        previewBondMesh.quaternion.copy(_quat);
        previewBondMesh.scale.set(0.085, len, 0.085);
        previewBondMesh.visible = true;
      };

      const onPointerDown = (ev: PointerEvent) => {
        pointerDownPos = { x: ev.clientX, y: ev.clientY };
        lastPos = { x: ev.clientX, y: ev.clientY };
        hasMoved = false;
        velX = 0;
        velY = 0;

        if (ev.button === 2 || ev.button === 1) {
          pointerAction = 'pan';
          try {
            renderer.domElement.setPointerCapture(ev.pointerId);
          } catch {
            // ignore
          }
          return;
        }
        if (ev.button !== 0) return;

        getPointerNdc(ev);
        raycaster.setFromCamera(pointerNdc, camera);
        const meshes = Array.from(atomMeshes.values());
        const hits = raycaster.intersectObjects(meshes, false);
        const hitAtomId: number | null =
          hits.length > 0 && typeof hits[0].object.userData?.atomId === 'number'
            ? hits[0].object.userData.atomId
            : null;

        const mode = stateRef.current.toolMode;

        if (hitAtomId !== null && (mode === 'drag' || (mode === 'select' && ev.shiftKey))) {
          activeAtomId = hitAtomId;
          pointerAction = 'dragAtom';
          hits[0].object.getWorldPosition(_tmpWorldPos);
          dragPlane.setFromNormalAndCoplanarPoint(_zNormal, _tmpWorldPos);
          pushUndoSnapshot(stateRef.current.atoms, stateRef.current.bonds);
        } else if (hitAtomId !== null && mode === 'build' && !stateRef.current.activeTemplate) {
          activeAtomId = hitAtomId;
          pointerAction = 'buildDrag';
          hits[0].object.getWorldPosition(_tmpWorldPos);
          dragPlane.setFromNormalAndCoplanarPoint(_zNormal, _tmpWorldPos);
        } else {
          // Clicking/dragging background rotates ONLY the molecule
          activeAtomId = hitAtomId;
          pointerAction = 'rotate';
        }

        try {
          renderer.domElement.setPointerCapture(ev.pointerId);
        } catch {
          // ignore
        }
      };

      const onPointerMove = (ev: PointerEvent) => {
        if (pointerAction === 'none') return;
        const dx = ev.clientX - lastPos.x;
        const dy = ev.clientY - lastPos.y;
        lastPos = { x: ev.clientX, y: ev.clientY };

        if (Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y) > 4) {
          hasMoved = true;
        }

        if (pointerAction === 'pan') {
          const panScale = camera.position.z * 0.0018;
          moleculeGroup.position.x += dx * panScale;
          moleculeGroup.position.y -= dy * panScale;
          requestRender();
          return;
        }

        if (pointerAction === 'rotate') {
          if (!hasMoved) return;
          const rx = dx * 0.009;
          const ry = dy * 0.009;
          _qYaw.setFromAxisAngle(_axisY, rx);
          _qPitch.setFromAxisAngle(_axisX, ry);
          moleculeGroup.quaternion.premultiply(_qYaw).premultiply(_qPitch).normalize();
          velX = rx * 0.65;
          velY = ry * 0.65;
          requestRender();
          return;
        }

        if (pointerAction === 'dragAtom' && activeAtomId !== null) {
          getPointerNdc(ev);
          raycaster.setFromCamera(pointerNdc, camera);
          if (raycaster.ray.intersectPlane(dragPlane, dragWorldPt)) {
            moleculeGroup.updateMatrixWorld();
            dragLocalPt.copy(dragWorldPt);
            moleculeGroup.worldToLocal(dragLocalPt);

            const nextAtoms = stateRef.current.atoms.map((a) =>
              a.id === activeAtomId
                ? {
                    ...a,
                    x: Number(dragLocalPt.x.toFixed(4)),
                    y: Number(dragLocalPt.y.toFixed(4)),
                    z: Number(dragLocalPt.z.toFixed(4)),
                  }
                : a
            );
            stateRef.current.atoms = nextAtoms;
            updatePositionsInPlace(nextAtoms, stateRef.current.bonds);
          }
          return;
        }

        if (pointerAction === 'buildDrag' && activeAtomId !== null) {
          if (!hasMoved) return;
          const { atoms: curAtoms, bonds: curBonds, selectedElement: el, selectedBondOrder: order } =
            stateRef.current;
          const originAtom = curAtoms.find((a) => a.id === activeAtomId);
          if (!originAtom) return;
          _vecA.set(originAtom.x, originAtom.y, originAtom.z);

          getPointerNdc(ev);
          raycaster.setFromCamera(pointerNdc, camera);
          const hits = raycaster.intersectObjects(Array.from(atomMeshes.values()), false);
          const hoverId =
            hits.length > 0 && typeof hits[0].object.userData?.atomId === 'number'
              ? hits[0].object.userData.atomId
              : null;

          if (hoverId !== null && hoverId !== activeAtomId) {
            const targetAtom = curAtoms.find((a) => a.id === hoverId);
            if (targetAtom) {
              _vecB.set(targetAtom.x, targetAtom.y, targetAtom.z);
              const valid = canPreviewBondMutation(curAtoms, curBonds, activeAtomId, hoverId, el, order);
              setPreviewCylinder(_vecA, _vecB, true, valid);
              requestRender();
              return;
            }
          }

          if (raycaster.ray.intersectPlane(dragPlane, dragWorldPt)) {
            moleculeGroup.updateMatrixWorld();
            dragLocalPt.copy(dragWorldPt);
            moleculeGroup.worldToLocal(dragLocalPt);
            const valid = canPreviewBondMutation(curAtoms, curBonds, activeAtomId, null, el, order);
            setPreviewCylinder(_vecA, dragLocalPt, false, valid);
            requestRender();
          }
        }
      };

      const onPointerUp = (ev: PointerEvent) => {
        const action = pointerAction;
        const startAtom = activeAtomId;
        pointerAction = 'none';
        activeAtomId = null;
        previewBondMesh.visible = false;

        try {
          renderer.domElement.releasePointerCapture(ev.pointerId);
        } catch {
          // ignore
        }

        if (action === 'pan') return;

        if (action === 'dragAtom' && startAtom !== null) {
          if (hasMoved) {
            setAtoms([...stateRef.current.atoms]);
            setSelectedAtomIds([startAtom]);
            scheduleGraphSync(stateRef.current.atoms, stateRef.current.bonds);
          }
          requestRender();
          return;
        }

        const {
          atoms: curAtoms,
          bonds: curBonds,
          toolMode: mode,
          selectedElement: el,
          activeTemplate: tpl,
          selectedBondOrder: order,
        } = stateRef.current;

        // Drag-to-Bond / Drag-to-Build release (supports connecting to target atom or sprouting new bonded atom)
        if (action === 'buildDrag' && startAtom !== null && hasMoved) {
          getPointerNdc(ev);
          raycaster.setFromCamera(pointerNdc, camera);
          const hits = raycaster.intersectObjects(Array.from(atomMeshes.values()), false);
          const targetId =
            hits.length > 0 && typeof hits[0].object.userData?.atomId === 'number'
              ? hits[0].object.userData.atomId
              : null;

          if (targetId !== null && targetId !== startAtom) {
            const res = connectOrCycleBond(curAtoms, curBonds, startAtom, targetId, order);
            if (res.error) {
              setStatusError(res.error);
              requestRender();
              return;
            }
            setStatusError(null);
            applyGraphMutation(res.atoms, res.bonds);
            setBondStartAtomId(null);
            setSelectedAtomIds([startAtom, targetId]);
            return;
          }

          if (raycaster.ray.intersectPlane(dragPlane, dragWorldPt)) {
            moleculeGroup.updateMatrixWorld();
            dragLocalPt.copy(dragWorldPt);
            moleculeGroup.worldToLocal(dragLocalPt);
            const originAtom = curAtoms.find((a) => a.id === startAtom);
            if (originAtom) {
              const dist = Math.hypot(
                dragLocalPt.x - originAtom.x,
                dragLocalPt.y - originAtom.y,
                dragLocalPt.z - originAtom.z
              );
              if (dist >= 0.15) {
                const res = sproutNewAtomAtPosition(curAtoms, curBonds, startAtom, el, dragLocalPt, order);
                if (res.error) {
                  setStatusError(res.error);
                  requestRender();
                  return;
                }
                setStatusError(null);
                applyGraphMutation(res.atoms, res.bonds);
                setBondStartAtomId(null);
                if (typeof res.createdAtomId === 'number' && res.createdAtomId >= 0) {
                  setSelectedAtomIds([res.createdAtomId]);
                }
                return;
              }
            }
          }
          requestRender();
          return;
        }

        // If user dragged background to rotate, trigger inertia render and return
        if (hasMoved) {
          if (!isSoftwareGl && (Math.abs(velX) > 1e-4 || Math.abs(velY) > 1e-4)) {
            requestRender();
          }
          return;
        }

        // Single-click handling (< 4px motion)
        if (ev.button !== 0) return;

        getPointerNdc(ev);
        raycaster.setFromCamera(pointerNdc, camera);

        const atomHits = raycaster.intersectObjects(Array.from(atomMeshes.values()), false);
        const bondHits =
          atomHits.length === 0
            ? raycaster.intersectObjects(bondMeshes.map((b) => b.mesh), false)
            : [];

        const hitAtomId: number | null =
          atomHits.length > 0 && typeof atomHits[0].object.userData?.atomId === 'number'
            ? atomHits[0].object.userData.atomId
            : null;
        let hitBondId: number | null =
          bondHits.length > 0 && typeof bondHits[0].object.userData?.bondId === 'number'
            ? bondHits[0].object.userData.bondId
            : null;

        // Fallback segment-proximity hit detection so clicking the center gap of double/triple bonds works cleanly
        if (hitAtomId === null && hitBondId === null) {
          moleculeGroup.updateMatrixWorld();
          let bestDistSq = 0.16 * 0.16;
          for (const bn of curBonds) {
            const a = curAtoms.find((x) => x.id === bn.a);
            const b = curAtoms.find((x) => x.id === bn.b);
            if (!a || !b) continue;
            if (!stateRef.current.showHydrogens && (a.element === 'H' || b.element === 'H')) continue;
            _vecA.set(a.x, a.y, a.z).applyMatrix4(moleculeGroup.matrixWorld);
            _vecB.set(b.x, b.y, b.z).applyMatrix4(moleculeGroup.matrixWorld);
            const dSq = raycaster.ray.distanceSqToSegment(_vecA, _vecB);
            if (dSq < bestDistSq) {
              bestDistSq = dSq;
              hitBondId = bn.id;
            }
          }
        }

        if (mode === 'select') {
          if (hitAtomId !== null) {
            setSelectedBondId(null);
            setSelectedAtomIds((prev) => {
              if (ev.shiftKey) {
                if (prev.includes(hitAtomId)) return prev.filter((id) => id !== hitAtomId);
                return [...prev.slice(-3), hitAtomId];
              }
              if (prev.includes(hitAtomId)) {
                return prev.length === 1 ? [] : prev.filter((id) => id !== hitAtomId);
              }
              return prev.length < 4 ? [...prev, hitAtomId] : [...prev.slice(1), hitAtomId];
            });
          } else if (hitBondId !== null) {
            const b = curBonds.find((x) => x.id === hitBondId);
            if (b) {
              setSelectedBondId(hitBondId);
              setSelectedAtomIds([b.a, b.b]);
            }
          } else {
            setSelectedAtomIds([]);
            setSelectedBondId(null);
          }
          return;
        }

        if (mode === 'build') {
          if (tpl) {
            if (hitAtomId !== null) {
              const res = attachRing3D(curAtoms, curBonds, tpl, hitAtomId);
              if (res.error) {
                setStatusError(res.error);
                return;
              }
              setStatusError(null);
              applyGraphMutation(res.atoms, res.bonds);
            } else {
              const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(
                _zNormal,
                moleculeGroup.position
              );
              const pt = new THREE.Vector3();
              if (raycaster.ray.intersectPlane(plane, pt)) {
                moleculeGroup.updateMatrixWorld();
                moleculeGroup.worldToLocal(pt);
                const res = attachRing3D(curAtoms, curBonds, tpl, undefined, pt);
                if (res.error) {
                  setStatusError(res.error);
                  return;
                }
                setStatusError(null);
                applyGraphMutation(res.atoms, res.bonds);
              }
            }
            return;
          }

          if (hitAtomId !== null) {
            const res = sproutNewAtom(curAtoms, curBonds, hitAtomId, el, order);
            if (res.error) {
              setStatusError(res.error);
              return;
            }
            setStatusError(null);
            applyGraphMutation(res.atoms, res.bonds);
            if (typeof res.createdAtomId === 'number' && res.createdAtomId >= 0) {
              setSelectedAtomIds([res.createdAtomId]);
            }
          } else if (hitBondId !== null) {
            const res = cycleBondOrderById(curAtoms, curBonds, hitBondId, order);
            if (res.error) {
              setStatusError(res.error);
              return;
            }
            setStatusError(null);
            applyGraphMutation(res.atoms, res.bonds);
            setSelectedBondId(hitBondId);
          } else {
            const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(
              _zNormal,
              moleculeGroup.position
            );
            const pt = new THREE.Vector3();
            if (raycaster.ray.intersectPlane(plane, pt)) {
              moleculeGroup.updateMatrixWorld();
              moleculeGroup.worldToLocal(pt);
              setStatusError(null);
              const res = placeFloatingAtom(curAtoms, curBonds, el, pt);
              applyGraphMutation(res.atoms, res.bonds);
              setSelectedAtomIds([res.createdAtomId]);
            }
          }
          return;
        }

        if (mode === 'erase') {
          if (hitAtomId !== null) {
            const res = deleteAtomFromGraph(curAtoms, curBonds, hitAtomId);
            applyGraphMutation(res.atoms, res.bonds);
            setSelectedAtomIds([]);
            setSelectedBondId(null);
          } else if (hitBondId !== null) {
            const res = deleteBondFromGraph(curAtoms, curBonds, hitBondId);
            applyGraphMutation(res.atoms, res.bonds);
            setSelectedBondId(null);
          }
        }
      };

      const onWheel = (ev: WheelEvent) => {
        ev.preventDefault();
        const nextZ = camera.position.z * (1 + ev.deltaY * 0.0012);
        camera.position.z = Math.max(3.2, Math.min(50, nextZ));
        requestRender();
      };

      const onContextMenu = (ev: MouseEvent) => ev.preventDefault();

      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('pointermove', onPointerMove);
      renderer.domElement.addEventListener('pointerup', onPointerUp);
      renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
      renderer.domElement.addEventListener('contextmenu', onContextMenu);

      const ro = new ResizeObserver((entries) => {
        if (disposed) return;
        for (const entry of entries) {
          const nw = Math.max(160, entry.contentRect.width);
          const nh = Math.max(200, entry.contentRect.height);
          camera.aspect = nw / nh;
          camera.updateProjectionMatrix();
          renderer.setSize(nw, nh);
          requestRender();
        }
      });
      ro.observe(container);

      threeRef.current = {
        scene,
        camera,
        renderer,
        moleculeGroup,
        atomMeshes,
        haloMeshes,
        bondMeshes,
        previewBondMesh,
        sphereGeo,
        cylGeo,
        matCache,
        updatePositionsInPlace,
        requestRender,
        fitCamera,
      };
      requestRender();

      return () => {
        disposed = true;
        ro.disconnect();
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('pointermove', onPointerMove);
        renderer.domElement.removeEventListener('pointerup', onPointerUp);
        renderer.domElement.removeEventListener('wheel', onWheel);
        renderer.domElement.removeEventListener('contextmenu', onContextMenu);
        if (rafId) window.cancelAnimationFrame(rafId);

        moleculeGroup.clear();
        sphereGeo.dispose();
        cylGeo.dispose();
        previewMat.dispose();
        matCache.forEach((m) => m.dispose());
        matCache.clear();
        envTexture.dispose();
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
        threeRef.current = null;
      };
    }, [applyGraphMutation, pushUndoSnapshot, scheduleGraphSync]);

    // Fast mesh sync using shared geometry & cached materials
    useEffect(() => {
      const ctx = threeRef.current;
      if (!ctx) return;
      const {
        moleculeGroup,
        atomMeshes,
        haloMeshes,
        bondMeshes,
        previewBondMesh,
        sphereGeo,
        cylGeo,
        matCache,
        requestRender,
      } = ctx;

      const getCachedMat = (key: string, create: () => THREE.Material) => {
        let m = matCache.get(key);
        if (!m) {
          m = create();
          matCache.set(key, m);
        }
        return m;
      };

      // Clear previous atom/bond meshes while keeping previewBondMesh
      for (const child of [...moleculeGroup.children]) {
        if (child !== previewBondMesh) {
          moleculeGroup.remove(child);
        }
      }
      atomMeshes.clear();
      haloMeshes.clear();
      bondMeshes.length = 0;

      const selectedAtomSet = new Set(selectedAtomIds);
      const hiAtomSet = new Set(highlightAtomIndices);
      const hiBondSet = new Set(highlightBondIndices);
      const atomById = new Map<number, Atom3D>();
      for (const a of atoms) atomById.set(a.id, a);

      const ringMatSel = getCachedMat('halo_sel', () =>
        new THREE.MeshBasicMaterial({
          color: 0x0d7a7f,
          transparent: true,
          opacity: 0.34,
          side: THREE.DoubleSide,
        })
      );
      const ringMatHi = getCachedMat('halo_hi', () =>
        new THREE.MeshBasicMaterial({
          color: 0xf59e0b,
          transparent: true,
          opacity: 0.34,
          side: THREE.DoubleSide,
        })
      );
      const bondMatStd = getCachedMat('bond_std', () =>
        new THREE.MeshStandardMaterial({ color: 0x8ea7b5, roughness: 0.48, metalness: 0.14 })
      );
      const bondMatSel = getCachedMat('bond_sel', () =>
        new THREE.MeshStandardMaterial({
          color: 0x0d7a7f,
          roughness: 0.3,
          metalness: 0.22,
          emissive: new THREE.Color(0x0d7a7f),
          emissiveIntensity: 0.35,
        })
      );
      const bondMatHi = getCachedMat('bond_hi', () =>
        new THREE.MeshStandardMaterial({
          color: 0xd97706,
          roughness: 0.32,
          metalness: 0.2,
          emissive: new THREE.Color(0xd97706),
          emissiveIntensity: 0.32,
        })
      );

      for (const atom of atoms) {
        if (!showHydrogens && atom.element === 'H') continue;
        const spec = getElementSpec(atom.element);
        const isSel = selectedAtomSet.has(atom.id) || bondStartAtomId === atom.id;
        const isHi = hiAtomSet.has(atom.id);
        const stateKey = isSel ? 'sel' : isHi ? 'hi' : 'std';

        const radius =
          renderStyle === 'spacefill'
            ? spec.vdwRadius * 0.92
            : atom.element === 'H'
            ? 0.24
            : Math.max(0.32, Math.min(0.56, spec.covalentRadius * 0.48));

        const mat = getCachedMat(`atom_${atom.element}_${stateKey}`, () =>
          new THREE.MeshPhysicalMaterial({
            color: spec.cpkHex,
            roughness: atom.element === 'H' ? 0.28 : 0.22,
            metalness: atom.element === 'C' ? 0.16 : 0.08,
            clearcoat: 0.72,
            clearcoatRoughness: 0.14,
            emissive: isSel
              ? new THREE.Color(0x0d9488)
              : isHi
              ? new THREE.Color(0xd97706)
              : new THREE.Color(0x000000),
            emissiveIntensity: isSel ? 0.42 : isHi ? 0.38 : 0,
          })
        );

        const mesh = new THREE.Mesh(sphereGeo, mat);
        mesh.position.set(atom.x, atom.y, atom.z);
        mesh.scale.setScalar(radius);
        mesh.userData = { atomId: atom.id };
        moleculeGroup.add(mesh);
        atomMeshes.set(atom.id, mesh);

        if (isSel || isHi) {
          const halo = new THREE.Mesh(sphereGeo, isSel ? ringMatSel : ringMatHi);
          halo.position.set(atom.x, atom.y, atom.z);
          halo.scale.setScalar(radius * 1.24);
          moleculeGroup.add(halo);
          haloMeshes.set(atom.id, halo);
        }
      }

      if (renderStyle === 'ball_stick') {
        for (const bond of bonds) {
          const a = atomById.get(bond.a);
          const b = atomById.get(bond.b);
          if (!a || !b) continue;
          if (!showHydrogens && (a.element === 'H' || b.element === 'H')) continue;

          _vecA.set(a.x, a.y, a.z);
          _vecB.set(b.x, b.y, b.z);
          _dir.subVectors(_vecB, _vecA);
          const len = _dir.length();
          if (len < 1e-4) continue;
          _dir.divideScalar(len);
          _mid.addVectors(_vecA, _vecB).multiplyScalar(0.5);
          _quat.setFromUnitVectors(_up, _dir);

          const isBondSel =
            selectedBondId === bond.id ||
            (selectedAtomSet.has(bond.a) && selectedAtomSet.has(bond.b));
          const isBondHi =
            hiBondSet.has(bond.id) || (hiAtomSet.has(bond.a) && hiAtomSet.has(bond.b));
          const mat = isBondSel ? bondMatSel : isBondHi ? bondMatHi : bondMatStd;

          if (bond.order === 1) {
            const m = new THREE.Mesh(cylGeo, mat);
            m.position.copy(_mid);
            m.quaternion.copy(_quat);
            m.scale.set(0.085, len, 0.085);
            m.userData = { bondId: bond.id };
            moleculeGroup.add(m);
            bondMeshes.push({ bondId: bond.id, a: bond.a, b: bond.b, order: 1, offset: 0, rad: 0.085, mesh: m });
          } else {
            _perp.crossVectors(_dir, _up);
            if (_perp.lengthSq() < 1e-4) _perp.crossVectors(_dir, _fallback);
            _perp.normalize();
            const offsets = bond.order === 2 ? [-0.075, 0.075] : [-0.1, 0, 0.1];
            const rad = bond.order === 2 ? 0.056 : 0.044;
            for (const off of offsets) {
              const m = new THREE.Mesh(cylGeo, mat);
              m.position.copy(_mid).addScaledVector(_perp, off);
              m.quaternion.copy(_quat);
              m.scale.set(rad, len, rad);
              m.userData = { bondId: bond.id };
              moleculeGroup.add(m);
              bondMeshes.push({ bondId: bond.id, a: bond.a, b: bond.b, order: bond.order, offset: off, rad, mesh: m });
            }
          }
        }
      }

      if (!showLabels) {
        setLabelOverlays((prev) => (prev.length === 0 ? prev : []));
      }
      requestRender();
    }, [
      atoms,
      bonds,
      renderStyle,
      showHydrogens,
      showLabels,
      selectedAtomIds,
      selectedBondId,
      bondStartAtomId,
      highlightAtomIndices,
      highlightBondIndices,
    ]);

    // Keyboard shortcuts: Delete selected atom/bond, Undo/Redo
    useEffect(() => {
      const onKeyDown = (ev: KeyboardEvent) => {
        const tag = (ev.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

        if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'z') {
          ev.preventDefault();
          if (ev.shiftKey) handleRedo();
          else handleUndo();
          return;
        }
        if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'y') {
          ev.preventDefault();
          handleRedo();
          return;
        }
        if (ev.key === 'Delete' || ev.key === 'Backspace') {
          if (selectedBondId !== null) {
            ev.preventDefault();
            const res = deleteBondFromGraph(stateRef.current.atoms, stateRef.current.bonds, selectedBondId);
            applyGraphMutation(res.atoms, res.bonds);
            setSelectedBondId(null);
            setSelectedAtomIds([]);
          } else if (selectedAtomIds.length === 1) {
            ev.preventDefault();
            const res = deleteAtomFromGraph(stateRef.current.atoms, stateRef.current.bonds, selectedAtomIds[0]);
            applyGraphMutation(res.atoms, res.bonds);
            setSelectedAtomIds([]);
          }
        }
      };
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }, [applyGraphMutation, handleRedo, handleUndo, selectedAtomIds, selectedBondId]);

    const geometrySelection = useMemo(() => {
      if (selectedAtomIds.length === 2) {
        const a = atoms.find((x) => x.id === selectedAtomIds[0]);
        const b = atoms.find((x) => x.id === selectedAtomIds[1]);
        if (!a || !b) return null;
        const bond = bonds.find(
          (bn) => (bn.a === a.id && bn.b === b.id) || (bn.a === b.id && bn.b === a.id)
        );
        return {
          type: 'distance' as const,
          a,
          b,
          bond,
          value: measureDistance(a, b),
        };
      }
      if (selectedAtomIds.length === 3) {
        const a = atoms.find((x) => x.id === selectedAtomIds[0]);
        const b = atoms.find((x) => x.id === selectedAtomIds[1]);
        const c = atoms.find((x) => x.id === selectedAtomIds[2]);
        if (!a || !b || !c) return null;
        return {
          type: 'angle' as const,
          a,
          b,
          c,
          value: measureAngleDeg(a, b, c),
        };
      }
      if (selectedAtomIds.length === 4) {
        const a = atoms.find((x) => x.id === selectedAtomIds[0]);
        const b = atoms.find((x) => x.id === selectedAtomIds[1]);
        const c = atoms.find((x) => x.id === selectedAtomIds[2]);
        const d = atoms.find((x) => x.id === selectedAtomIds[3]);
        if (!a || !b || !c || !d) return null;
        return {
          type: 'dihedral' as const,
          a,
          b,
          c,
          d,
          value: measureDihedralDeg(a, b, c, d),
        };
      }
      if (selectedAtomIds.length === 1) {
        const a = atoms.find((x) => x.id === selectedAtomIds[0]);
        if (!a) return null;
        return { type: 'atom' as const, a };
      }
      return null;
    }, [atoms, bonds, selectedAtomIds]);

    const handleClearCanvas = () => {
      if (atoms.length > 0) pushUndoSnapshot(atoms, bonds);
      stateRef.current.atoms = [];
      stateRef.current.bonds = [];
      setAtoms([]);
      setBonds([]);
      setSelectedAtomIds([]);
      setSelectedBondId(null);
      setBondStartAtomId(null);
      setProfile(null);
      onProfileChange?.(null);
      setSmilesBar('');
      setStatusError(null);
      setStatusNotice(null);
    };

    const handleOptimizeMMFF94 = async () => {
      if (atoms.length === 0) {
        setStatusError('Add or load a molecule before running MMFF94s optimization.');
        return;
      }
      setIsOptimizing(true);
      setStatusError(null);
      setStatusNotice(null);
      try {
        const res = await fetch('/api/molecule/optimize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ atoms, bonds, name: profile?.compoundName }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          setStatusError(data.error || 'MMFF94s optimization failed.');
          return;
        }
        const optProfile: MolecularProfileData = data.profile;
        pushUndoSnapshot(atoms, bonds);
        stateRef.current.atoms = optProfile.atoms3d;
        stateRef.current.bonds = optProfile.bonds3d;
        setAtoms(optProfile.atoms3d);
        setBonds(optProfile.bonds3d);
        setProfile(optProfile);
        onProfileChange?.(optProfile);
        setSmilesBar(optProfile.canonicalSmiles);
        setStatusNotice(
          `MMFF94s: ${optProfile.initialEnergyKcalMol?.toFixed(2) ?? '?'} → ${optProfile.minimizedEnergyKcalMol?.toFixed(2) ?? '?'} kcal/mol`
        );
        window.requestAnimationFrame(() => threeRef.current?.fitCamera(false));
      } catch (err: any) {
        setStatusError(err?.message || 'MMFF94s optimization error.');
      } finally {
        setIsOptimizing(false);
      }
    };

    const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      const text = await file.text();
      await loadInputInto3D({ molOrSdf: text, name: file.name.replace(/\.(mol|sdf)$/i, '') });
    };

    const handleDownloadFile = (fmt: 'mol' | 'sdf') => {
      if (!profile) return;
      const content = fmt === 'mol' ? profile.molblock3d : profile.sdf3d;
      const mime = fmt === 'mol' ? 'chemical/x-mdl-molfile' : 'chemical/x-mdl-sdfile';
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${(profile.compoundName || 'molecule').replace(/[^a-zA-Z0-9_-]/g, '_')}_3D.${fmt}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    };

    const handleSelectTemplate = (ringType: 'benzene' | 'cyclohexane' | 'cyclopentane') => {
      setActiveTemplate((prev) => {
        const next = prev === ringType ? null : ringType;
        if (next) setToolMode('build');
        return next;
      });
    };

    const cursorClass =
      toolMode === 'drag'
        ? 'cursor-grab'
        : toolMode === 'build'
        ? 'cursor-crosshair'
        : toolMode === 'erase'
        ? 'cursor-not-allowed'
        : 'cursor-default';

    return (
      <div className="glass-panel w-full rounded-2xl overflow-hidden flex flex-col font-sans">
        {/* Top Editor Header */}
        <div className="glass-toolbar flex flex-wrap items-center justify-between gap-2 min-h-12 px-4 py-1.5 border-b border-[#c8e2ea] text-xs">
          <span className="font-bold text-[15px] text-[#0c2235] tracking-tight">
            3D Molecular Workspace
          </span>

          <div className="flex items-center gap-1.5 flex-wrap">
            <input
              ref={fileInputRef}
              type="file"
              accept=".mol,.sdf,.MOL,.SDF"
              onChange={handleImportFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="glass-btn h-8 px-2.5 text-[12px] font-medium rounded-lg cursor-pointer"
            >
              Import .MOL/.SDF
            </button>
            {profile && (
              <>
                <button
                  type="button"
                  onClick={() => handleDownloadFile('mol')}
                  className="glass-btn h-8 px-2.5 text-[12px] font-medium rounded-lg cursor-pointer"
                >
                  .MOL
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadFile('sdf')}
                  className="glass-btn h-8 px-2.5 text-[12px] font-medium rounded-lg cursor-pointer"
                >
                  .SDF
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleOptimizeMMFF94}
              disabled={isOptimizing || atoms.length === 0}
              className="h-8 px-3 bg-[#0d7a7f] hover:bg-[#095e62] disabled:opacity-45 text-white text-[12px] font-semibold rounded-lg cursor-pointer transition-colors"
            >
              {isOptimizing ? 'Optimizing...' : 'Optimize (MMFF94s)'}
            </button>
          </div>
        </div>

        {/* SMILES & Preset Bar */}
        <div className="px-3.5 py-2 border-b border-[#d5e7ec] bg-white/55 flex flex-wrap items-center gap-2 text-xs">
          <div className="flex-1 min-w-[200px] flex items-center gap-1.5">
            <input
              type="text"
              value={smilesBar}
              onChange={(e) => setSmilesBar(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') loadInputInto3D({ smiles: smilesBar.trim() });
              }}
              placeholder="Enter SMILES..."
              className="w-full h-8 px-2.5 font-sans text-[12px] border border-[#bedbe4] rounded-lg focus:outline-none focus:border-[#0d7a7f] bg-white text-[#0c2235]"
            />
            <button
              type="button"
              onClick={() => loadInputInto3D({ smiles: smilesBar.trim() })}
              disabled={isBusy}
              className="glass-btn-teal h-8 px-3 rounded-lg text-[12px] font-semibold shrink-0 cursor-pointer disabled:opacity-50"
            >
              {isBusy ? 'Loading...' : 'Load'}
            </button>
          </div>

          <select
            aria-label="Load preset molecule"
            value=""
            onChange={(e) => {
              const found = PRESET_3D_STRUCTURES.find((p) => p.name === e.target.value);
              if (found) loadInputInto3D({ smiles: found.smiles, name: found.name });
            }}
            className="h-8 px-2.5 bg-white border border-[#bedbe4] rounded-lg text-[12px] font-medium text-[#18364c] focus:outline-none focus:border-[#0d7a7f] cursor-pointer"
          >
            <option value="" disabled>
              Presets...
            </option>
            {PRESET_3D_STRUCTURES.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        {/* Tool, Display Style & History Bar */}
        <div className="px-3.5 py-2 border-b border-[#d5e7ec] bg-[#eef7fa]/90 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
          <div className="flex items-center gap-1 flex-wrap">
            {[
              { id: 'select' as const, label: 'Select' },
              { id: 'build' as const, label: 'Build' },
              { id: 'drag' as const, label: 'Drag Atom' },
              { id: 'erase' as const, label: 'Erase' },
            ].map(({ id, label }) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setToolMode(id);
                  if (id !== 'build') setActiveTemplate(null);
                  setBondStartAtomId(null);
                }}
                className={`h-7 px-2.5 rounded-md font-medium cursor-pointer transition-colors ${
                  toolMode === id
                    ? 'bg-[#0d7a7f] text-white'
                    : 'bg-white text-[#2e4b5f] border border-[#cde3e9] hover:text-[#0c2235]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            <div className="inline-flex rounded-md border border-[#cde3e9] overflow-hidden bg-white">
              <button
                type="button"
                onClick={() => setRenderStyle('ball_stick')}
                className={`h-7 px-2 font-medium cursor-pointer ${
                  renderStyle === 'ball_stick' ? 'bg-[#dff2f4] text-[#0d7a7f]' : 'text-[#4e6b7f]'
                }`}
              >
                Ball &amp; Stick
              </button>
              <button
                type="button"
                onClick={() => setRenderStyle('spacefill')}
                className={`h-7 px-2 font-medium border-l border-[#cde3e9] cursor-pointer ${
                  renderStyle === 'spacefill' ? 'bg-[#dff2f4] text-[#0d7a7f]' : 'text-[#4e6b7f]'
                }`}
              >
                Space-Fill
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowHydrogens((v) => !v)}
              className={`h-7 px-2 rounded-md border font-medium cursor-pointer ${
                showHydrogens
                  ? 'bg-white border-[#7ec2c7] text-[#0d7a7f]'
                  : 'bg-white border-[#cde3e9] text-[#537083]'
              }`}
            >
              {showHydrogens ? 'H: On' : 'H: Off'}
            </button>

            <button
              type="button"
              onClick={() => setShowLabels((v) => !v)}
              className={`h-7 px-2 rounded-md border font-medium cursor-pointer ${
                showLabels
                  ? 'bg-white border-[#7ec2c7] text-[#0d7a7f]'
                  : 'bg-white border-[#cde3e9] text-[#537083]'
              }`}
            >
              Labels
            </button>

            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              className="h-7 px-2 rounded-md bg-white border border-[#cde3e9] text-[#2e4b5f] hover:text-[#0d7a7f] disabled:opacity-35 cursor-pointer font-medium"
            >
              Undo
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              className="h-7 px-2 rounded-md bg-white border border-[#cde3e9] text-[#2e4b5f] hover:text-[#0d7a7f] disabled:opacity-35 cursor-pointer font-medium"
            >
              Redo
            </button>
            <button
              type="button"
              onClick={() => threeRef.current?.fitCamera(true)}
              className="h-7 px-2 rounded-md bg-white border border-[#cde3e9] text-[#2e4b5f] hover:text-[#0d7a7f] cursor-pointer font-medium"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={handleClearCanvas}
              className="h-7 px-2 rounded-md bg-white border border-[#cde3e9] text-[#537083] hover:text-rose-700 cursor-pointer font-medium"
            >
              Clear
            </button>
          </div>
        </div>

        {/* Element Palette, Rings & Bond Order Strip */}
        <div className="px-3.5 py-1.5 border-b border-[#d5e7ec] bg-white/85 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
          <div className="flex items-center gap-1 flex-wrap">
            {EDITOR_PALETTE_ELEMENTS.map((el) => {
              const spec = getElementSpec(el);
              const isActive = activeTemplate === null && selectedElement === el;
              return (
                <button
                  key={el}
                  type="button"
                  onClick={() => {
                    setSelectedElement(el);
                    setActiveTemplate(null);
                  }}
                  className={`h-6.5 px-2 rounded border font-semibold cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-[#0c2235] text-white border-[#0c2235]'
                      : 'bg-white text-[#173247] border-[#cde3e9] hover:border-[#0d7a7f]'
                  }`}
                  title={spec.name}
                >
                  {el}
                </button>
              );
            })}
            <span className="h-4 w-px bg-[#cde3e9] mx-0.5" />
            {(
              [
                { id: 'benzene' as const, label: 'Benzene' },
                { id: 'cyclohexane' as const, label: 'Cyclohexane' },
                { id: 'cyclopentane' as const, label: 'Cyclopentane' },
              ] as const
            ).map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => handleSelectTemplate(tpl.id)}
                className={`h-6.5 px-2 rounded border font-medium cursor-pointer transition-colors ${
                  activeTemplate === tpl.id
                    ? 'bg-[#0c2235] text-white border-[#0c2235]'
                    : 'bg-white text-[#173247] border-[#cde3e9] hover:border-[#0d7a7f]'
                }`}
                title={`Select ${tpl.label} (click canvas to place)`}
              >
                {tpl.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            {([1, 2, 3] as const).map((ord) => (
              <button
                key={ord}
                type="button"
                onClick={() => {
                  setSelectedBondOrder(ord);
                  setActiveTemplate(null);
                  setToolMode('build');
                }}
                className={`h-6.5 px-2 rounded border font-semibold cursor-pointer ${
                  selectedBondOrder === ord
                    ? 'bg-[#0d7a7f] text-white border-[#0d7a7f]'
                    : 'bg-white text-[#2e4b5f] border-[#cde3e9]'
                }`}
              >
                {ord === 1 ? 'Single' : ord === 2 ? 'Double' : 'Triple'}
              </button>
            ))}
          </div>
        </div>

        {/* 3D WebGL Canvas */}
        <div className={`relative w-full h-[350px] sm:h-[385px] bg-[#f4fafc] ${cursorClass}`}>
          <div ref={mountRef} className="w-full h-full" />

          {showLabels && labelOverlays.length > 0 && (
            <div className="absolute inset-0 pointer-events-none overflow-hidden">
              {labelOverlays.map((lbl) => (
                <span
                  key={lbl.id}
                  style={{
                    left: `${lbl.x}px`,
                    top: `${lbl.y}px`,
                    transform: 'translate(-50%, -125%)',
                  }}
                  className="absolute px-1 rounded bg-white/90 border border-[#b7d6df] text-[10px] font-sans font-semibold text-[#0c2235]"
                >
                  {lbl.text}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Contextual Geometry & Atom Inspector Strip */}
        {geometrySelection && (
          <div className="px-3.5 py-2 border-t border-[#cde3e9] bg-[#eef7fa] flex flex-wrap items-center justify-between gap-3 text-[12px]">
            {geometrySelection.type === 'atom' && (
              <>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-[#0c2235]">
                    Atom #{geometrySelection.a.id + 1} ({geometrySelection.a.element})
                  </span>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      const res = changeAtomElement(atoms, bonds, geometrySelection.a.id, selectedElement);
                      if (res.error) {
                        setStatusError(res.error);
                        return;
                      }
                      setStatusError(null);
                      applyGraphMutation(res.atoms, res.bonds);
                    }}
                    className="h-7 px-2.5 bg-white border border-[#7ec2c7] text-[#0d7a7f] rounded-md font-semibold cursor-pointer"
                  >
                    Set → {selectedElement}
                  </button>
                  <div className="inline-flex items-center rounded-md border border-[#cde3e9] bg-white overflow-hidden">
                    <span className="px-2 text-[11px] text-[#537083]">Charge</span>
                    {([-1, 0, 1] as const).map((chg) => (
                      <button
                        key={chg}
                        type="button"
                        onClick={() => {
                          const res = setAtomFormalCharge(atoms, bonds, geometrySelection.a.id, chg);
                          if (res.error) {
                            setStatusError(res.error);
                            return;
                          }
                          setStatusError(null);
                          applyGraphMutation(res.atoms, res.bonds);
                        }}
                        className={`h-7 px-2 text-[11px] font-semibold border-l border-[#cde3e9] cursor-pointer ${
                          geometrySelection.a.formalCharge === chg
                            ? 'bg-[#0d7a7f] text-white'
                            : 'text-[#2e4b5f]'
                        }`}
                      >
                        {chg > 0 ? `+${chg}` : chg}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            {geometrySelection.type === 'distance' && (
              <>
                <div className="font-semibold text-[#0c2235]">
                  {geometrySelection.a.element}{geometrySelection.a.id + 1}–{geometrySelection.b.element}{geometrySelection.b.id + 1}:{' '}
                  <span className="text-[#0d7a7f]">{geometrySelection.value.toFixed(3)} Å</span>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    type="range"
                    min={0.7}
                    max={3.5}
                    step={0.01}
                    value={Math.min(3.5, Math.max(0.7, geometrySelection.value))}
                    onPointerDown={() => pushUndoSnapshot(atoms, bonds)}
                    onChange={(e) => {
                      const res = setBondLength(
                        atoms,
                        bonds,
                        geometrySelection.a.id,
                        geometrySelection.b.id,
                        Number(e.target.value)
                      );
                      stateRef.current.atoms = res.atoms;
                      stateRef.current.bonds = res.bonds;
                      setAtoms(res.atoms);
                      setBonds(res.bonds);
                      threeRef.current?.updatePositionsInPlace(res.atoms, res.bonds);
                      scheduleGraphSync(res.atoms, res.bonds, 280);
                    }}
                    className="w-28 accent-[#0d7a7f] cursor-pointer"
                  />
                  <input
                    type="number"
                    step={0.05}
                    min={0.5}
                    max={4.5}
                    value={geometrySelection.value}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      if (!Number.isFinite(v)) return;
                      const res = setBondLength(
                        atoms,
                        bonds,
                        geometrySelection.a.id,
                        geometrySelection.b.id,
                        v
                      );
                      applyGraphMutation(res.atoms, res.bonds);
                    }}
                    className="w-18 h-7 px-2 bg-white border border-[#bedbe4] rounded font-sans text-[11.5px]"
                  />
                  <span className="text-[11px] text-[#537083]">Å</span>
                  {geometrySelection.bond && (
                    <div className="inline-flex items-center rounded border border-[#cde3e9] bg-white overflow-hidden ml-1">
                      {([1, 2, 3] as const).map((ord) => (
                        <button
                          key={ord}
                          type="button"
                          onClick={() => {
                            const res = connectOrCycleBond(
                              atoms,
                              bonds,
                              geometrySelection.a.id,
                              geometrySelection.b.id,
                              ord
                            );
                            if (res.error) {
                              setStatusError(res.error);
                              return;
                            }
                            setStatusError(null);
                            applyGraphMutation(res.atoms, res.bonds);
                          }}
                          className={`h-7 px-2 text-[11px] font-semibold cursor-pointer ${
                            geometrySelection.bond?.order === ord
                              ? 'bg-[#0d7a7f] text-white'
                              : 'text-[#2e4b5f]'
                          }`}
                        >
                          {ord === 1 ? 'Single' : ord === 2 ? 'Double' : 'Triple'}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            {geometrySelection.type === 'angle' && (
              <>
                <div className="font-semibold text-[#0c2235]">
                  Angle ({geometrySelection.a.element}{geometrySelection.a.id + 1}–{geometrySelection.b.element}{geometrySelection.b.id + 1}–{geometrySelection.c.element}{geometrySelection.c.id + 1}):{' '}
                  <span className="text-[#0d7a7f]">{geometrySelection.value.toFixed(1)}°</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={30}
                    max={179}
                    step={0.5}
                    value={Math.min(179, Math.max(30, geometrySelection.value))}
                    onPointerDown={() => pushUndoSnapshot(atoms, bonds)}
                    onChange={(e) => {
                      const res = setBondAngleDeg(
                        atoms,
                        bonds,
                        geometrySelection.a.id,
                        geometrySelection.b.id,
                        geometrySelection.c.id,
                        Number(e.target.value)
                      );
                      stateRef.current.atoms = res.atoms;
                      stateRef.current.bonds = res.bonds;
                      setAtoms(res.atoms);
                      setBonds(res.bonds);
                      threeRef.current?.updatePositionsInPlace(res.atoms, res.bonds);
                      scheduleGraphSync(res.atoms, res.bonds, 280);
                    }}
                    className="w-32 accent-[#0d7a7f] cursor-pointer"
                  />
                  <input
                    type="number"
                    step={1}
                    min={15}
                    max={179.9}
                    value={geometrySelection.value}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      if (!Number.isFinite(v)) return;
                      const res = setBondAngleDeg(
                        atoms,
                        bonds,
                        geometrySelection.a.id,
                        geometrySelection.b.id,
                        geometrySelection.c.id,
                        v
                      );
                      applyGraphMutation(res.atoms, res.bonds);
                    }}
                    className="w-18 h-7 px-2 bg-white border border-[#bedbe4] rounded font-sans text-[11.5px]"
                  />
                  <span className="text-[11px] text-[#537083]">°</span>
                </div>
              </>
            )}

            {geometrySelection.type === 'dihedral' && (
              <>
                <div className="font-semibold text-[#0c2235]">
                  Dihedral ({geometrySelection.a.id + 1}–{geometrySelection.b.id + 1}–{geometrySelection.c.id + 1}–{geometrySelection.d.id + 1}):{' '}
                  <span className="text-[#0d7a7f]">{geometrySelection.value.toFixed(1)}°</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={1}
                    value={geometrySelection.value}
                    onPointerDown={() => pushUndoSnapshot(atoms, bonds)}
                    onChange={(e) => {
                      const res = setDihedralAngleDeg(
                        atoms,
                        bonds,
                        geometrySelection.a.id,
                        geometrySelection.b.id,
                        geometrySelection.c.id,
                        geometrySelection.d.id,
                        Number(e.target.value)
                      );
                      stateRef.current.atoms = res.atoms;
                      stateRef.current.bonds = res.bonds;
                      setAtoms(res.atoms);
                      setBonds(res.bonds);
                      threeRef.current?.updatePositionsInPlace(res.atoms, res.bonds);
                      scheduleGraphSync(res.atoms, res.bonds, 280);
                    }}
                    className="w-32 accent-[#0d7a7f] cursor-pointer"
                  />
                  <input
                    type="number"
                    step={5}
                    min={-180}
                    max={180}
                    value={geometrySelection.value}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      if (!Number.isFinite(v)) return;
                      const res = setDihedralAngleDeg(
                        atoms,
                        bonds,
                        geometrySelection.a.id,
                        geometrySelection.b.id,
                        geometrySelection.c.id,
                        geometrySelection.d.id,
                        v
                      );
                      applyGraphMutation(res.atoms, res.bonds);
                    }}
                    className="w-18 h-7 px-2 bg-white border border-[#bedbe4] rounded font-sans text-[11.5px]"
                  />
                  <span className="text-[11px] text-[#537083]">°</span>
                </div>
              </>
            )}
          </div>
        )}

        {/* Clean Single-Line Status / Error Bar */}
        {(statusError || statusNotice || profile) && (
          <div className="px-3.5 py-1.5 border-t border-[#d5e7ec] bg-white/80 text-[11.5px] space-y-1">
            {statusError && (
              <div className="text-rose-800 bg-rose-50/90 border border-rose-200 px-2.5 py-1 rounded-lg font-medium">
                {statusError}
              </div>
            )}
            {statusNotice && !statusError && (
              <div className="text-[#0c2235] bg-[#eef8fa] border border-[#c8e2ea] px-2.5 py-1 rounded-lg font-medium">
                {statusNotice}
              </div>
            )}
            {profile && (
              <div className="flex items-center text-[#4e6b7f]">
                <span className="truncate font-sans text-[11.5px] text-[#0c2235]">
                  SMILES: <span className="select-all">{profile.canonicalSmiles}</span>
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    );
  })
);

Molecular3DEditor.displayName = 'Molecular3DEditor';
