import React, { useEffect, useRef } from 'react';
import type { MotionValue } from 'motion/react';

interface MolecularBackdropProps {
  scrollProgress?: number;
  scrollMotion?: MotionValue<number>;
  variant?: 'landing' | 'workspace';
}

export const MolecularBackdrop: React.FC<MolecularBackdropProps> = React.memo(({
  scrollProgress = 0,
  scrollMotion,
  variant = 'workspace',
}) => {
  const isLanding = variant === 'landing';
  const ambientLayerRef = useRef<HTMLDivElement>(null);
  const svgLayerRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (!scrollMotion) return;

    const applyParallax = (progress: number) => {
      const shiftY = isLanding ? progress * -42 : progress * -18;
      const ambientScale = isLanding ? 1 + progress * 0.08 : 1 + progress * 0.018;
      const svgScale = 1 + progress * (isLanding ? 0.14 : 0.03);

      if (ambientLayerRef.current) {
        ambientLayerRef.current.style.transform = `translate3d(0, ${shiftY * 0.5}px, 0) scale(${ambientScale})`;
      }
      if (svgLayerRef.current) {
        svgLayerRef.current.style.transform = `translate3d(0, ${shiftY}px, 0) scale(${svgScale})`;
      }
    };

    applyParallax(scrollMotion.get());
    const unsubscribe = scrollMotion.on('change', applyParallax);
    return () => unsubscribe();
  }, [scrollMotion, isLanding]);

  const effectiveProgress = scrollMotion ? 0 : scrollProgress;
  const parallaxShiftY = isLanding ? effectiveProgress * -42 : effectiveProgress * -18;
  const parallaxScale = isLanding ? 1 + effectiveProgress * 0.08 : 1 + effectiveProgress * 0.018;

  return (
    <div
      aria-hidden="true"
      className="no-print fixed inset-0 z-0 overflow-hidden pointer-events-none select-none transition-opacity duration-300"
      style={{ contain: 'strict', transform: 'translateZ(0)' }}
    >
      {/* Base Ambient Rich Icy-Blue / Aqua / Greenish-Blue Gradient */}
      <div
        className="absolute inset-0 bg-[linear-gradient(132deg,#daf0f6_0%,#cce8f1_28%,#d2eef0_58%,#dff3f2_84%,#eaf7f8_100%)]"
      />

      {/* Soft Aqua / Mint / Light Greenish-Blue Ambient Depth Layer */}
      <div
        ref={ambientLayerRef}
        className={`absolute inset-0 will-change-transform ${scrollMotion ? '' : 'transition-transform duration-150 ease-out'}`}
        style={{
          transform: `translate3d(0, ${parallaxShiftY * 0.5}px, 0) scale(${parallaxScale})`,
          contain: 'layout style',
        }}
      >
        {/* Top-left icy sky-blue glow */}
        <div
          className="absolute -top-24 -left-24 w-[620px] h-[620px] rounded-full opacity-90 blur-3xl
            bg-[radial-gradient(circle,rgba(148,214,232,0.68)_0%,rgba(182,229,242,0.34)_52%,transparent_76%)]"
        />

        {/* Top-right soft aqua & greenish-blue horizon */}
        <div
          className="absolute -top-20 right-[-8%] w-[560px] h-[560px] rounded-full opacity-85 blur-3xl
            bg-[radial-gradient(circle,rgba(154,226,222,0.62)_0%,rgba(178,229,240,0.32)_50%,transparent_76%)]"
        />

        {/* Center-bottom cool mint-aqua luminescence behind glass panels */}
        <div
          className="absolute bottom-[-18%] left-[12%] w-[580px] h-[580px] rounded-full opacity-85 blur-3xl
            bg-[radial-gradient(circle,rgba(145,219,218,0.60)_0%,rgba(176,228,240,0.30)_55%,transparent_76%)]"
        />

        {/* Bottom-right soft icy teal mist */}
        <div
          className="absolute bottom-[-12%] right-[4%] w-[520px] h-[520px] rounded-full opacity-80 blur-3xl
            bg-[radial-gradient(circle,rgba(160,224,234,0.58)_0%,rgba(190,238,232,0.28)_55%,transparent_76%)]"
        />
      </div>

      {/* Subtle Frosted Glass Molecular Spheres & Flowing Ribbons (cool aqua/ice-blue) */}
      <svg
        ref={svgLayerRef}
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className={`absolute inset-0 w-full h-full will-change-transform transition-opacity duration-500 ${
          isLanding ? 'opacity-90' : 'opacity-55'
        }`}
        style={{
          transform: `translate3d(0, ${parallaxShiftY}px, 0) scale(${1 + effectiveProgress * (isLanding ? 0.14 : 0.03)})`,
        }}
      >
        <defs>
          <radialGradient id="glassSphereIce" cx="32%" cy="28%" r="68%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.96" />
            <stop offset="36%" stopColor="#DCF1F6" stopOpacity="0.62" />
            <stop offset="76%" stopColor="#B4DCE6" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.82" />
          </radialGradient>

          <radialGradient id="glassSphereMint" cx="30%" cy="26%" r="70%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
            <stop offset="40%" stopColor="#E0F4F1" stopOpacity="0.58" />
            <stop offset="78%" stopColor="#B6E1DC" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.84" />
          </radialGradient>

          <linearGradient id="glassBondIce" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.88" />
            <stop offset="50%" stopColor="#C4E1EA" stopOpacity="0.48" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.82" />
          </linearGradient>

          <linearGradient id="ribbonAqua" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#BCE6F0" stopOpacity="0.38" />
            <stop offset="50%" stopColor="#CFEFED" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#D7EFF5" stopOpacity="0.32" />
          </linearGradient>
        </defs>

        {/* Flowing Translucent Aqua Ribbons */}
        <path
          d="M 880 -40 C 1020 120, 1180 180, 1480 140 L 1480 -40 Z"
          className="fill-[url(#ribbonAqua)]"
        />
        <path
          d="M 960 -30 C 1100 130, 1240 240, 1470 290"
          fill="none"
          className="stroke-white/65"
          strokeWidth="1.5"
        />
        <path
          d="M -40 580 C 160 620, 290 730, 420 930 L -40 930 Z"
          className="fill-[url(#ribbonAqua)]"
        />
        <path
          d="M -30 620 C 145 660, 255 760, 360 925"
          fill="none"
          className="stroke-white/60"
          strokeWidth="1.5"
        />

        {/* Top-Left Molecular Cluster */}
        <g>
          <line x1="165" y1="78" x2="98" y2="265" className="stroke-[url(#glassBondIce)]" strokeWidth="14" strokeLinecap="round" />
          <line x1="165" y1="78" x2="325" y2="165" className="stroke-[url(#glassBondIce)]" strokeWidth="11" strokeLinecap="round" />
          <line x1="165" y1="78" x2="215" y2="-15" className="stroke-[url(#glassBondIce)]" strokeWidth="12" strokeLinecap="round" />

          <circle cx="165" cy="78" r="64" className="fill-[url(#glassSphereIce)] stroke-white/85" strokeWidth="1.2" />
          <ellipse cx="144" cy="54" rx="20" ry="11" transform="rotate(-24 144 54)" fill="#FFFFFF" className="opacity-70" />

          <circle cx="90" cy="285" r="78" className="fill-[url(#glassSphereMint)] stroke-white/85" strokeWidth="1.2" />
          <ellipse cx="64" cy="256" rx="24" ry="13" transform="rotate(-28 64 256)" fill="#FFFFFF" className="opacity-75" />

          <circle cx="332" cy="172" r="42" className="fill-[url(#glassSphereIce)] stroke-white/80" strokeWidth="1.1" />
          <ellipse cx="318" cy="156" rx="13" ry="7" transform="rotate(-20 318 156)" fill="#FFFFFF" className="opacity-70" />
        </g>

        {/* Bottom-Right Molecular Cluster */}
        <g>
          <line x1="1265" y1="735" x2="1135" y2="835" className="stroke-[url(#glassBondIce)]" strokeWidth="14" strokeLinecap="round" />
          <line x1="1265" y1="735" x2="1325" y2="575" className="stroke-[url(#glassBondIce)]" strokeWidth="11" strokeLinecap="round" />
          <line x1="1265" y1="735" x2="1420" y2="805" className="stroke-[url(#glassBondIce)]" strokeWidth="12" strokeLinecap="round" />

          <circle cx="1265" cy="735" r="68" className="fill-[url(#glassSphereMint)] stroke-white/85" strokeWidth="1.2" />
          <ellipse cx="1240" cy="710" rx="22" ry="12" transform="rotate(-24 1240 710)" fill="#FFFFFF" className="opacity-75" />

          <circle cx="1328" cy="568" r="44" className="fill-[url(#glassSphereIce)] stroke-white/80" strokeWidth="1.1" />
          <ellipse cx="1313" cy="552" rx="14" ry="8" transform="rotate(-24 1313 552)" fill="#FFFFFF" className="opacity-75" />

          <circle cx="1125" cy="842" r="56" className="fill-[url(#glassSphereIce)] stroke-white/80" strokeWidth="1.1" />
          <ellipse cx="1105" cy="822" rx="17" ry="9" transform="rotate(-22 1105 822)" fill="#FFFFFF" className="opacity-70" />
        </g>

        {/* Subtle Cool Bokeh Circles */}
        <circle cx="510" cy="145" r="14" className="fill-white/55" />
        <circle cx="1015" cy="390" r="18" className="fill-cyan-100/55" />
        <circle cx="385" cy="690" r="22" className="fill-teal-100/50" />
        <circle cx="885" cy="765" r="12" className="fill-sky-100/55" />
      </svg>
    </div>
  );
});

