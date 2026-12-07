import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { getElementSpec } from '../lib/chem3d';
import type { Atom3D, Bond3D } from '../types';

interface Molecule3DViewerProps {
  atoms: Atom3D[];
  bonds: Bond3D[];
  highlightAtomIndices?: number[];
  highlightBondIndices?: number[];
  heightClass?: string;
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
const EMPTY_INDICES: number[] = [];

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

export const Molecule3DViewer: React.FC<Molecule3DViewerProps> = React.memo(({
  atoms,
  bonds,
  highlightAtomIndices = EMPTY_INDICES,
  highlightBondIndices = EMPTY_INDICES,
  heightClass = 'h-[260px]',
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [renderStyle, setRenderStyle] = useState<'ball_stick' | 'spacefill'>('ball_stick');
  const [showHydrogens, setShowHydrogens] = useState<boolean>(true);
  const [resetCounter, setResetCounter] = useState(0);

  const sceneRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    moleculeGroup: THREE.Group;
    sphereGeo: THREE.SphereGeometry;
    cylGeo: THREE.CylinderGeometry;
    matCache: Map<string, THREE.Material>;
    requestRender: () => void;
    fitCamera: (resetRot?: boolean) => void;
  } | null>(null);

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
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0xf3fafc, 1);

    const w = container.clientWidth || 320;
    const h = container.clientHeight || 260;
    renderer.setSize(w, h);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf3fafc);

    const camera = new THREE.PerspectiveCamera(40, w / Math.max(1, h), 0.1, 200);
    camera.position.set(0, 0, 12);
    camera.lookAt(0, 0, 0);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.35);
    keyLight.position.set(8, 10, 9);
    scene.add(keyLight);

    const hemiLight = new THREE.HemisphereLight(0xe0f7fa, 0x90bac7, 0.85);
    scene.add(hemiLight);

    const rimLight = new THREE.DirectionalLight(0x0d7a7f, 0.55);
    rimLight.position.set(-8, -5, -7);
    scene.add(rimLight);

    const moleculeGroup = new THREE.Group();
    scene.add(moleculeGroup);

    const sphereGeo = new THREE.SphereGeometry(1, 24, 18);
    const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 14, 1);
    const matCache = new Map<string, THREE.Material>();

    let rafId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let velX = 0;
    let velY = 0;
    let isDragging = false;
    let dragMode: 'rotate' | 'pan' = 'rotate';
    let lastX = 0;
    let lastY = 0;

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
        if (!isSoftwareGl && !isDragging && (Math.abs(velX) > 1e-4 || Math.abs(velY) > 1e-4)) {
          _qYaw.setFromAxisAngle(_axisY, velX);
          _qPitch.setFromAxisAngle(_axisX, velY);
          moleculeGroup.quaternion.premultiply(_qYaw).premultiply(_qPitch).normalize();
          velX *= 0.86;
          velY *= 0.86;
          renderDirty = true;
        } else if (!isDragging) {
          velX = 0;
          velY = 0;
        }

        renderer.render(scene, camera);
        const done = () => {
          renderBusy = false;
          if (renderDirty && !disposed) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    const fitCamera = (resetRot = false) => {
      if (resetRot) {
        moleculeGroup.quaternion.identity();
        moleculeGroup.position.set(0, 0, 0);
        velX = 0;
        velY = 0;
      }
      const prevQuat = moleculeGroup.quaternion.clone();
      const prevPos = moleculeGroup.position.clone();
      moleculeGroup.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(moleculeGroup);
      moleculeGroup.quaternion.copy(prevQuat);
      moleculeGroup.position.copy(prevPos);

      if (box.isEmpty()) {
        camera.position.set(0, 0, 10);
        requestRender();
        return;
      }
      const size = new THREE.Vector3();
      box.getSize(size);
      const maxDim = Math.max(size.x, size.y, size.z, 2.2);
      const dist = (maxDim / (2 * Math.tan((camera.fov * Math.PI) / 360))) * 1.45;
      camera.position.set(0, 0, Math.max(3.5, Math.min(45, dist)));
      camera.lookAt(0, 0, 0);
      requestRender();
    };

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      dragMode = e.button === 2 || e.button === 1 ? 'pan' : 'rotate';
      lastX = e.clientX;
      lastY = e.clientY;
      velX = 0;
      velY = 0;
      try {
        renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;

      if (dragMode === 'pan') {
        const panScale = camera.position.z * 0.0018;
        moleculeGroup.position.x += dx * panScale;
        moleculeGroup.position.y -= dy * panScale;
      } else {
        const rx = dx * 0.009;
        const ry = dy * 0.009;
        _qYaw.setFromAxisAngle(_axisY, rx);
        _qPitch.setFromAxisAngle(_axisX, ry);
        moleculeGroup.quaternion.premultiply(_qYaw).premultiply(_qPitch).normalize();
        velX = rx * 0.65;
        velY = ry * 0.65;
      }
      requestRender();
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!isDragging) return;
      isDragging = false;
      try {
        renderer.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      if (!isSoftwareGl && (Math.abs(velX) > 1e-4 || Math.abs(velY) > 1e-4)) {
        requestRender();
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const nextZ = camera.position.z * (1 + e.deltaY * 0.0012);
      camera.position.z = Math.max(3.2, Math.min(48, nextZ));
      requestRender();
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
    renderer.domElement.addEventListener('contextmenu', onContextMenu);

    const ro = new ResizeObserver((entries) => {
      if (disposed) return;
      for (const entry of entries) {
        const nw = Math.max(100, entry.contentRect.width);
        const nh = Math.max(100, entry.contentRect.height);
        camera.aspect = nw / nh;
        camera.updateProjectionMatrix();
        renderer.setSize(nw, nh);
        requestRender();
      }
    });
    ro.observe(container);

    sceneRef.current = {
      scene,
      camera,
      moleculeGroup,
      sphereGeo,
      cylGeo,
      matCache,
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
      matCache.forEach((m) => m.dispose());
      matCache.clear();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    const ctx = sceneRef.current;
    if (!ctx) return;
    const { moleculeGroup, sphereGeo, cylGeo, matCache, requestRender, fitCamera } = ctx;

    moleculeGroup.clear();

    const getCachedMat = (key: string, create: () => THREE.Material) => {
      let m = matCache.get(key);
      if (!m) {
        m = create();
        matCache.set(key, m);
      }
      return m;
    };

    const highlightAtoms = new Set(highlightAtomIndices);
    const highlightBonds = new Set(highlightBondIndices);
    const atomMap = new Map<number, Atom3D>();
    for (const a of atoms) atomMap.set(a.id, a);

    const bondMatStd = getCachedMat('bond_std', () =>
      new THREE.MeshStandardMaterial({ color: 0x8ea7b5, roughness: 0.48, metalness: 0.14 })
    );
    const bondMatHi = getCachedMat('bond_hi', () =>
      new THREE.MeshStandardMaterial({
        color: 0x0d9488,
        roughness: 0.35,
        metalness: 0.2,
        emissive: new THREE.Color(0x0d9488),
        emissiveIntensity: 0.35,
      })
    );
    const ringMatHi = getCachedMat('ring_hi', () =>
      new THREE.MeshBasicMaterial({
        color: 0x0d7a7f,
        transparent: true,
        opacity: 0.32,
        side: THREE.DoubleSide,
      })
    );

    for (const atom of atoms) {
      if (!showHydrogens && atom.element === 'H') continue;
      const spec = getElementSpec(atom.element);
      const isHi = highlightAtoms.has(atom.id);
      const radius =
        renderStyle === 'spacefill'
          ? spec.vdwRadius * 0.92
          : atom.element === 'H'
          ? 0.24
          : Math.max(0.32, Math.min(0.56, spec.covalentRadius * 0.48));

      const mat = getCachedMat(`atom_${atom.element}_${isHi ? 'hi' : 'std'}`, () =>
        new THREE.MeshPhysicalMaterial({
          color: spec.cpkHex,
          roughness: atom.element === 'H' ? 0.28 : 0.22,
          metalness: atom.element === 'C' ? 0.16 : 0.08,
          clearcoat: 0.72,
          clearcoatRoughness: 0.14,
          emissive: isHi ? new THREE.Color(0x0d9488) : new THREE.Color(0x000000),
          emissiveIntensity: isHi ? 0.45 : 0,
        })
      );

      const mesh = new THREE.Mesh(sphereGeo, mat);
      mesh.position.set(atom.x, atom.y, atom.z);
      mesh.scale.setScalar(radius);
      moleculeGroup.add(mesh);

      if (isHi) {
        const halo = new THREE.Mesh(sphereGeo, ringMatHi);
        halo.position.set(atom.x, atom.y, atom.z);
        halo.scale.setScalar(radius * 1.24);
        moleculeGroup.add(halo);
      }
    }

    if (renderStyle === 'ball_stick') {
      for (const bond of bonds) {
        const a = atomMap.get(bond.a);
        const b = atomMap.get(bond.b);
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

        const isHi =
          highlightBonds.has(bond.id) ||
          (highlightAtoms.has(bond.a) && highlightAtoms.has(bond.b));
        const mat = isHi ? bondMatHi : bondMatStd;

        if (bond.order === 1) {
          const m = new THREE.Mesh(cylGeo, mat);
          m.position.copy(_mid);
          m.quaternion.copy(_quat);
          m.scale.set(0.085, len, 0.085);
          moleculeGroup.add(m);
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
            moleculeGroup.add(m);
          }
        }
      }
    }

    fitCamera(false);
    requestRender();
  }, [atoms, bonds, renderStyle, showHydrogens, highlightAtomIndices, highlightBondIndices]);

  useEffect(() => {
    if (resetCounter > 0) {
      sceneRef.current?.fitCamera(true);
    }
  }, [resetCounter]);

  return (
    <div className="w-full flex flex-col border border-[#d4d4d8] rounded-none overflow-hidden bg-white">
      <div className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 bg-[#f4f4f5] border-b border-[#d4d4d8] text-[11px] font-sans">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setRenderStyle('ball_stick')}
            className={`px-2 py-0.5 font-medium cursor-pointer transition-colors ${
              renderStyle === 'ball_stick'
                ? 'bg-[#0a0a0a] text-white border border-[#0a0a0a]'
                : 'bg-white text-[#27272a] border border-[#d4d4d8] hover:text-[#0a0a0a]'
            }`}
          >
            Ball &amp; Stick
          </button>
          <button
            type="button"
            onClick={() => setRenderStyle('spacefill')}
            className={`px-2 py-0.5 font-medium cursor-pointer transition-colors ${
              renderStyle === 'spacefill'
                ? 'bg-[#0a0a0a] text-white border border-[#0a0a0a]'
                : 'bg-white text-[#27272a] border border-[#d4d4d8] hover:text-[#0a0a0a]'
            }`}
          >
            Space-Fill
          </button>
          <button
            type="button"
            onClick={() => setShowHydrogens((v) => !v)}
            className={`px-2 py-0.5 font-medium cursor-pointer transition-colors ${
              showHydrogens
                ? 'bg-white text-[#0a0a0a] border border-[#0a0a0a]'
                : 'bg-white text-[#52525b] border border-[#d4d4d8]'
            }`}
          >
            {showHydrogens ? 'H: Shown' : 'H: Hidden'}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setResetCounter((c) => c + 1)}
          className="px-2 py-0.5 bg-white text-[#27272a] border border-[#d4d4d8] hover:text-[#0a0a0a] cursor-pointer font-medium"
        >
          Reset
        </button>
      </div>

      <div ref={mountRef} className={`w-full ${heightClass} relative cursor-grab active:cursor-grabbing`} />
    </div>
  );
});
