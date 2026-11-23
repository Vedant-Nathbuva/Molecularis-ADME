import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

interface AtomSpec {
  pos: [number, number, number];
  el: 'C' | 'O' | 'N' | 'S' | 'Q'; // Q = translucent quartz accent sphere
  r?: number;
}

interface BondSpec {
  a: number;
  b: number;
  order?: 1 | 2;
}

interface MoleculeBlueprint {
  atoms: AtomSpec[];
  bonds: BondSpec[];
  ringCenter?: [number, number, number];
  ringNormal?: [number, number, number];
  ringRadius?: number;
  position: [number, number, number];
  scale: number;
  baseRot: [number, number, number];
  rotSpeed: [number, number, number];
  floatAmp: number;
  floatSpeed: number;
  floatPhase: number;
}

// Pre-allocated math helpers outside animation loop (zero GC per frame)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _perp = new THREE.Vector3();
const _fallbackAxis = new THREE.Vector3(1, 0, 0);
const _quat = new THREE.Quaternion();

const BLUEPRINTS: MoleculeBlueprint[] = [
  // 1. Top-left foreground Aspirin-like salicylate 3D scaffold
  {
    atoms: [
      { pos: [1.35, 0.0, 0.12], el: 'C' },
      { pos: [0.68, 1.18, 0.05], el: 'C' },
      { pos: [-0.68, 1.18, -0.05], el: 'C' },
      { pos: [-1.35, 0.0, -0.12], el: 'C' },
      { pos: [-0.68, -1.18, -0.05], el: 'C' },
      { pos: [0.68, -1.18, 0.05], el: 'C' },
      { pos: [2.72, 0.12, 0.34], el: 'C' },
      { pos: [3.38, 1.15, 0.52], el: 'O' },
      { pos: [3.35, -1.04, 0.25], el: 'O' },
      { pos: [1.32, 2.38, 0.22], el: 'O' },
      { pos: [2.42, 2.68, -0.45], el: 'C' },
      { pos: [2.72, 3.85, -0.35], el: 'O' },
    ],
    bonds: [
      { a: 0, b: 1, order: 2 },
      { a: 1, b: 2, order: 1 },
      { a: 2, b: 3, order: 2 },
      { a: 3, b: 4, order: 1 },
      { a: 4, b: 5, order: 2 },
      { a: 5, b: 0, order: 1 },
      { a: 0, b: 6, order: 1 },
      { a: 6, b: 7, order: 2 },
      { a: 6, b: 8, order: 1 },
      { a: 1, b: 9, order: 1 },
      { a: 9, b: 10, order: 1 },
      { a: 10, b: 11, order: 2 },
    ],
    ringCenter: [0, 0, 0],
    ringNormal: [0.08, 0, 1],
    ringRadius: 0.72,
    position: [-6.6, 2.6, -2.5],
    scale: 0.76,
    baseRot: [0.42, 0.55, 0.18],
    rotSpeed: [0.06, 0.11, 0.04],
    floatAmp: 0.28,
    floatSpeed: 0.55,
    floatPhase: 0.0,
  },
  // 2. Top-right Aminopyrimidine kinase-hinge pharmacophore
  {
    atoms: [
      { pos: [1.32, 0.0, 0.0], el: 'N' },
      { pos: [0.66, 1.14, 0.1], el: 'C' },
      { pos: [-0.66, 1.14, 0.05], el: 'N' },
      { pos: [-1.32, 0.0, -0.08], el: 'C' },
      { pos: [-0.66, -1.14, -0.12], el: 'C' },
      { pos: [0.66, -1.14, -0.05], el: 'C' },
      { pos: [-2.68, 0.08, -0.2], el: 'N' },
      { pos: [1.34, 2.32, 0.25], el: 'C' },
      { pos: [2.68, 2.24, 0.52], el: 'O' },
      { pos: [0.74, 3.54, 0.06], el: 'N' },
    ],
    bonds: [
      { a: 0, b: 1, order: 2 },
      { a: 1, b: 2, order: 1 },
      { a: 2, b: 3, order: 2 },
      { a: 3, b: 4, order: 1 },
      { a: 4, b: 5, order: 2 },
      { a: 5, b: 0, order: 1 },
      { a: 3, b: 6, order: 1 },
      { a: 1, b: 7, order: 1 },
      { a: 7, b: 8, order: 2 },
      { a: 7, b: 9, order: 1 },
    ],
    ringCenter: [0, 0, 0],
    ringNormal: [0.05, 0.08, 1],
    ringRadius: 0.7,
    position: [6.5, 2.45, -3.2],
    scale: 0.78,
    baseRot: [-0.35, -0.65, 0.22],
    rotSpeed: [-0.05, 0.1, -0.03],
    floatAmp: 0.32,
    floatSpeed: 0.48,
    floatPhase: 1.4,
  },
  // 3. Bottom-left 3D Cyclohexane chair + sulfonamide cluster (sp3 depth)
  {
    atoms: [
      { pos: [1.25, 0.32, 0.35], el: 'C' },
      { pos: [0.58, 1.18, -0.45], el: 'C' },
      { pos: [-0.78, 0.92, -0.35], el: 'C' },
      { pos: [-1.25, -0.32, 0.35], el: 'C' },
      { pos: [-0.58, -1.18, -0.45], el: 'C' },
      { pos: [0.78, -0.92, -0.35], el: 'C' },
      { pos: [2.52, 0.56, 0.85], el: 'S' },
      { pos: [3.25, 1.55, 0.15], el: 'O' },
      { pos: [3.28, -0.52, 1.15], el: 'O' },
      { pos: [2.15, 1.18, 2.12], el: 'N' },
    ],
    bonds: [
      { a: 0, b: 1, order: 1 },
      { a: 1, b: 2, order: 1 },
      { a: 2, b: 3, order: 1 },
      { a: 3, b: 4, order: 1 },
      { a: 4, b: 5, order: 1 },
      { a: 5, b: 0, order: 1 },
      { a: 0, b: 6, order: 1 },
      { a: 6, b: 7, order: 2 },
      { a: 6, b: 8, order: 2 },
      { a: 6, b: 9, order: 1 },
    ],
    position: [-5.8, -2.65, -2.0],
    scale: 0.72,
    baseRot: [0.55, -0.45, -0.25],
    rotSpeed: [0.05, -0.09, 0.04],
    floatAmp: 0.26,
    floatSpeed: 0.62,
    floatPhase: 2.7,
  },
  // 4. Bottom-right Indole-like bicyclic scaffold
  {
    atoms: [
      { pos: [1.4, 0.0, 0.05], el: 'C' },
      { pos: [0.7, 1.21, 0.0], el: 'C' },
      { pos: [-0.7, 1.21, -0.05], el: 'C' },
      { pos: [-1.4, 0.0, -0.05], el: 'C' },
      { pos: [-0.7, -1.21, 0.0], el: 'C' },
      { pos: [0.7, -1.21, 0.05], el: 'C' },
      { pos: [-1.52, -2.35, 0.08], el: 'N' },
      { pos: [-2.72, -1.78, 0.04], el: 'C' },
      { pos: [-2.68, -0.42, -0.04], el: 'C' },
      { pos: [2.75, 0.05, 0.22], el: 'O' },
    ],
    bonds: [
      { a: 0, b: 1, order: 2 },
      { a: 1, b: 2, order: 1 },
      { a: 2, b: 3, order: 2 },
      { a: 3, b: 4, order: 1 },
      { a: 4, b: 5, order: 2 },
      { a: 5, b: 0, order: 1 },
      { a: 4, b: 6, order: 1 },
      { a: 6, b: 7, order: 1 },
      { a: 7, b: 8, order: 2 },
      { a: 8, b: 3, order: 1 },
      { a: 0, b: 9, order: 1 },
    ],
    ringCenter: [0, 0, 0],
    ringNormal: [0, 0, 1],
    ringRadius: 0.72,
    position: [5.95, -2.45, -1.8],
    scale: 0.74,
    baseRot: [-0.28, 0.72, -0.15],
    rotSpeed: [-0.04, -0.1, 0.05],
    floatAmp: 0.3,
    floatSpeed: 0.52,
    floatPhase: 4.1,
  },
  // 5. Distant deep-depth translucent quartz benzene ring behind center horizon
  {
    atoms: [
      { pos: [1.35, 0.0, 0.0], el: 'Q', r: 0.34 },
      { pos: [0.68, 1.18, 0.0], el: 'Q', r: 0.34 },
      { pos: [-0.68, 1.18, 0.0], el: 'Q', r: 0.34 },
      { pos: [-1.35, 0.0, 0.0], el: 'Q', r: 0.34 },
      { pos: [-0.68, -1.18, 0.0], el: 'Q', r: 0.34 },
      { pos: [0.68, -1.18, 0.0], el: 'Q', r: 0.34 },
    ],
    bonds: [
      { a: 0, b: 1, order: 1 },
      { a: 1, b: 2, order: 1 },
      { a: 2, b: 3, order: 1 },
      { a: 3, b: 4, order: 1 },
      { a: 4, b: 5, order: 1 },
      { a: 5, b: 0, order: 1 },
    ],
    position: [0.2, 3.6, -7.2],
    scale: 0.92,
    baseRot: [0.75, 0.25, 0.3],
    rotSpeed: [0.03, 0.06, -0.02],
    floatAmp: 0.22,
    floatSpeed: 0.38,
    floatPhase: 2.1,
  },
  // 6. Distant lower-center translucent quartz tetrahedral cluster
  {
    atoms: [
      { pos: [0.0, 0.0, 0.0], el: 'Q', r: 0.42 },
      { pos: [1.15, 0.85, 0.45], el: 'Q', r: 0.3 },
      { pos: [-1.15, 0.75, -0.55], el: 'Q', r: 0.3 },
      { pos: [0.25, -1.15, -0.55], el: 'Q', r: 0.3 },
      { pos: [-0.35, -0.65, 1.15], el: 'Q', r: 0.3 },
    ],
    bonds: [
      { a: 0, b: 1, order: 1 },
      { a: 0, b: 2, order: 1 },
      { a: 0, b: 3, order: 1 },
      { a: 0, b: 4, order: 1 },
    ],
    position: [-0.35, -3.55, -6.5],
    scale: 0.88,
    baseRot: [0.35, -0.8, 0.15],
    rotSpeed: [-0.04, 0.07, 0.03],
    floatAmp: 0.24,
    floatSpeed: 0.42,
    floatPhase: 5.0,
  },
];

function createBondMesh(
  a: [number, number, number],
  b: [number, number, number],
  radius: number,
  geo: THREE.CylinderGeometry,
  mat: THREE.Material
): THREE.Mesh {
  _vecA.set(a[0], a[1], a[2]);
  _vecB.set(b[0], b[1], b[2]);
  _mid.addVectors(_vecA, _vecB).multiplyScalar(0.5);
  _dir.subVectors(_vecB, _vecA);
  const len = _dir.length();
  _dir.normalize();
  _quat.setFromUnitVectors(_up, _dir);

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(_mid);
  mesh.quaternion.copy(_quat);
  mesh.scale.set(radius, len, radius);
  return mesh;
}

export const MolecularExploration3D: React.FC = () => {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Detect software WebGL cleanly from GPU renderer string (never UA)
    const isSoftwareGl = (() => {
      try {
        const probeCanvas = document.createElement('canvas');
        const gl = probeCanvas.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param) || '');
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0xd6eef4, 0.028);

    const camera = new THREE.PerspectiveCamera(42, width / Math.max(1, height), 0.1, 100);
    camera.position.set(0, 0, 12.2);
    camera.lookAt(0, 0, 0);

    // Mandatory studio reflection map for metallic/clearcoat spheres
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    pmremGenerator.dispose();

    // Warm/cool 3-point balanced studio lighting rig
    const keyLight = new THREE.DirectionalLight(0xfff5e8, 1.35);
    keyLight.position.set(7, 9, 8);
    scene.add(keyLight);

    const hemiLight = new THREE.HemisphereLight(0xd9f6fc, 0x89c4d1, 0.85);
    scene.add(hemiLight);

    const rimLight = new THREE.DirectionalLight(0x1cb2b8, 0.72);
    rimLight.position.set(-8, -4, -6);
    scene.add(rimLight);

    // Shared geometries & distinct PBR materials (roughness varies >= 0.25 across adjacent parts)
    const sphereGeo = new THREE.SphereGeometry(1, 24, 18);
    const bondGeo = new THREE.CylinderGeometry(1, 1, 1, 12, 1);

    const materials = {
      C: new THREE.MeshPhysicalMaterial({
        color: 0x16384e,
        roughness: 0.2,
        metalness: 0.34,
        clearcoat: 1.0,
        clearcoatRoughness: 0.12,
      }),
      O: new THREE.MeshPhysicalMaterial({
        color: 0x0d7a7f,
        roughness: 0.16,
        metalness: 0.18,
        clearcoat: 1.0,
        clearcoatRoughness: 0.1,
      }),
      N: new THREE.MeshPhysicalMaterial({
        color: 0x2a88aa,
        roughness: 0.18,
        metalness: 0.22,
        clearcoat: 1.0,
        clearcoatRoughness: 0.1,
      }),
      S: new THREE.MeshPhysicalMaterial({
        color: 0x5ea8a2,
        roughness: 0.22,
        metalness: 0.26,
        clearcoat: 0.9,
      }),
      Q: new THREE.MeshPhysicalMaterial({
        color: 0xe6f6fa,
        roughness: 0.15,
        metalness: 0.08,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.56,
      }),
      bond: new THREE.MeshStandardMaterial({
        color: 0x9ac6d4,
        roughness: 0.56,
        metalness: 0.1,
      }),
      bondSoft: new THREE.MeshStandardMaterial({
        color: 0xd3ecf3,
        roughness: 0.52,
        metalness: 0.06,
        transparent: true,
        opacity: 0.48,
      }),
      piRing: new THREE.MeshStandardMaterial({
        color: 0x149196,
        roughness: 0.48,
        metalness: 0.38,
        transparent: true,
        opacity: 0.42,
      }),
    };

    const extraDisposables: THREE.BufferGeometry[] = [];
    const animatedGroups: Array<{
      group: THREE.Group;
      bp: MoleculeBlueprint;
    }> = [];

    for (const bp of BLUEPRINTS) {
      const group = new THREE.Group();
      const isQuartz = bp.atoms.every((a) => a.el === 'Q');
      const bondMat = isQuartz ? materials.bondSoft : materials.bond;

      for (const atom of bp.atoms) {
        const radius = atom.r ?? (atom.el === 'C' ? 0.34 : atom.el === 'S' ? 0.4 : 0.33);
        const atomMesh = new THREE.Mesh(sphereGeo, materials[atom.el]);
        atomMesh.position.set(atom.pos[0], atom.pos[1], atom.pos[2]);
        atomMesh.scale.setScalar(radius);
        group.add(atomMesh);
      }

      for (const bond of bp.bonds) {
        const p1 = bp.atoms[bond.a].pos;
        const p2 = bp.atoms[bond.b].pos;
        if (bond.order === 2) {
          _vecA.set(p1[0], p1[1], p1[2]);
          _vecB.set(p2[0], p2[1], p2[2]);
          _dir.subVectors(_vecB, _vecA).normalize();
          _perp.crossVectors(_dir, _up);
          if (_perp.lengthSq() < 1e-4) _perp.crossVectors(_dir, _fallbackAxis);
          _perp.normalize().multiplyScalar(0.085);

          const p1a: [number, number, number] = [p1[0] + _perp.x, p1[1] + _perp.y, p1[2] + _perp.z];
          const p2a: [number, number, number] = [p2[0] + _perp.x, p2[1] + _perp.y, p2[2] + _perp.z];
          const p1b: [number, number, number] = [p1[0] - _perp.x, p1[1] - _perp.y, p1[2] - _perp.z];
          const p2b: [number, number, number] = [p2[0] - _perp.x, p2[1] - _perp.y, p2[2] - _perp.z];

          group.add(createBondMesh(p1a, p2a, 0.068, bondGeo, bondMat));
          group.add(createBondMesh(p1b, p2b, 0.068, bondGeo, bondMat));
        } else {
          group.add(createBondMesh(p1, p2, isQuartz ? 0.095 : 0.11, bondGeo, bondMat));
        }
      }

      if (bp.ringCenter && bp.ringNormal && bp.ringRadius) {
        const torusGeo = new THREE.TorusGeometry(bp.ringRadius, 0.036, 10, 32);
        extraDisposables.push(torusGeo);
        const torusMesh = new THREE.Mesh(torusGeo, materials.piRing);
        torusMesh.position.set(bp.ringCenter[0], bp.ringCenter[1], bp.ringCenter[2]);
        _dir.set(bp.ringNormal[0], bp.ringNormal[1], bp.ringNormal[2]).normalize();
        _quat.setFromUnitVectors(_vecA.set(0, 0, 1), _dir);
        torusMesh.quaternion.copy(_quat);
        group.add(torusMesh);
      }

      group.position.set(bp.position[0], bp.position[1], bp.position[2]);
      group.scale.setScalar(bp.scale);
      group.rotation.set(bp.baseRot[0], bp.baseRot[1], bp.baseRot[2]);
      scene.add(group);
      animatedGroups.push({ group, bp });
    }

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let disposed = false;
    let frameId = 0;
    let simTime = 0;
    let lastStamp = performance.now();

    function afterDraw(cb: () => void) {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.08, Math.max(0.001, (now - lastStamp) / 1000));
      lastStamp = now;

      if (!prefersReduced) {
        simTime += dt;
        for (let i = 0; i < animatedGroups.length; i++) {
          const item = animatedGroups[i];
          const { group, bp } = item;
          group.rotation.x = bp.baseRot[0] + simTime * bp.rotSpeed[0];
          group.rotation.y = bp.baseRot[1] + simTime * bp.rotSpeed[1];
          group.rotation.z = bp.baseRot[2] + simTime * bp.rotSpeed[2];
          group.position.y = bp.position[1] + Math.sin(simTime * bp.floatSpeed + bp.floatPhase) * bp.floatAmp;
        }
      }

      renderer.render(scene, camera);

      if (prefersReduced) return;
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    tick();

    const handleResize = () => {
      if (disposed || !container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (prefersReduced) {
        renderer.render(scene, camera);
      }
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);
    window.addEventListener('resize', handleResize);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      resizeObserver.disconnect();
      window.removeEventListener('resize', handleResize);

      sphereGeo.dispose();
      bondGeo.dispose();
      for (const g of extraDisposables) g.dispose();
      for (const m of Object.values(materials)) m.dispose();
      envTexture.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden bg-[linear-gradient(132deg,#daf0f6_0%,#cce8f1_28%,#d2eef0_58%,#dff3f2_84%,#eaf7f8_100%)]"
    >
      {/* Soft icy radial glows matching MOLECULARIS workspace atmosphere */}
      <div
        className="absolute -top-24 -left-24 w-[620px] h-[620px] rounded-full opacity-80 blur-3xl
          bg-[radial-gradient(circle,rgba(148,214,232,0.55)_0%,rgba(182,229,242,0.28)_52%,transparent_76%)]"
      />
      <div
        className="absolute bottom-[-14%] right-[2%] w-[560px] h-[560px] rounded-full opacity-75 blur-3xl
          bg-[radial-gradient(circle,rgba(145,219,218,0.52)_0%,rgba(176,228,240,0.25)_55%,transparent_76%)]"
      />
      {/* Isolated WebGL mount */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />
    </div>
  );
};
