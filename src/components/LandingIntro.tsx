import React, { useEffect, useState } from 'react';
import { ArrowRight, ChevronDown } from 'lucide-react';
import { MolecularBackdrop } from './MolecularBackdrop';

interface LandingIntroProps {
  onGetStarted: () => void;
}

export const LandingIntro: React.FC<LandingIntroProps> = ({ onGetStarted }) => {
  const [scrollProgress, setScrollProgress] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onMqChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onMqChange);

    let rafId = 0;
    const handleScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        const progress = Math.min(1, Math.max(0, window.scrollY / maxScroll));
        setScrollProgress(progress);
      });
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();

    return () => {
      window.removeEventListener('scroll', handleScroll);
      mq.removeEventListener('change', onMqChange);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const effectiveProgress = reducedMotion ? 0 : scrollProgress;
  // Cinematic restrained scroll-driven zoom & parallax
  const titleScale = 1 + effectiveProgress * 0.14;
  const titleTranslateY = effectiveProgress * -12;
  const copyOpacity = Math.max(0.88, 1 - effectiveProgress * 0.08);
  const ctaScale = 1 + effectiveProgress * 0.04;

  const handleScrollCue = () => {
    const targetY = Math.max(document.documentElement.scrollHeight - window.innerHeight, 0);
    window.scrollTo({ top: targetY, behavior: reducedMotion ? 'auto' : 'smooth' });
  };

  return (
    <div className="relative min-h-[185vh] w-full text-[#0f2438] font-sans">
      <MolecularBackdrop scrollProgress={effectiveProgress} variant="landing" />

      {/* Sticky Viewport Introduction Stage */}
      <div className="sticky top-0 h-screen w-full flex flex-col items-center justify-center px-6 overflow-hidden">
        <div className="relative z-10 max-w-4xl w-full flex flex-col items-center text-center">
          {/* Dominant Center-Aligned Title with Cinematic Scroll Zoom */}
          <h1
            className="font-sans font-bold tracking-[0.03em] select-none leading-none mb-5 transition-transform duration-150 ease-out
              bg-clip-text text-transparent
              bg-gradient-to-r from-[#0e2336] via-[#134658] to-[#0f767a]"
            style={{
              fontSize: 'clamp(3rem, 8.2vw, 6.25rem)',
              transform: `scale(${titleScale}) translate3d(0, ${titleTranslateY}px, 0)`,
            }}
          >
            MOLECULARIS
          </h1>

          {/* Subtitle */}
          <p
            className="font-sans text-lg sm:text-xl md:text-2xl font-medium tracking-tight text-[#122a40] mb-3 max-w-2xl text-balance"
            style={{ opacity: copyOpacity }}
          >
            Explore molecules. Understand properties. Discover possibilities.
          </p>

          {/* Description */}
          <p
            className="font-sans text-sm sm:text-base font-normal text-[#3b576b] leading-relaxed max-w-xl mb-10 text-balance"
            style={{ opacity: copyOpacity }}
          >
            An intelligent computational chemistry platform for molecular exploration, physicochemical analysis and ADME prediction.
          </p>

          {/* Primary GET STARTED CTA */}
          <button
            type="button"
            onClick={onGetStarted}
            style={{ transform: `scale(${ctaScale})` }}
            className="glass-cta-pill px-8 py-3.5 rounded-full inline-flex items-center gap-2.5 text-xs sm:text-sm font-semibold tracking-[0.12em] uppercase text-[#0f2b3f] hover:brightness-105 active:scale-[0.99] transition-all duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0f767a]"
          >
            <span>GET STARTED</span>
            <ArrowRight className="w-4 h-4 text-[#0f767a]" />
          </button>
        </div>

        {/* Subtle Scroll Indicator at Bottom */}
        <button
          type="button"
          onClick={handleScrollCue}
          aria-label="Scroll to zoom introduction"
          className="absolute bottom-7 left-1/2 -translate-x-1/2 p-2 text-[#4c6b7e] hover:text-[#0f2438] transition-opacity duration-300 cursor-pointer"
          style={{ opacity: effectiveProgress > 0.7 ? 0.25 : 0.75 }}
        >
          <ChevronDown className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};
