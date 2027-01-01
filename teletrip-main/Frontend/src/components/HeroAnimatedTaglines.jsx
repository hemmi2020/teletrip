import React, { useEffect, useState } from 'react';
// eslint-disable-next-line no-unused-vars
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';

export const SCRIM_TINTS = {
  navy: { label: 'Deep Navy', rgb: '2, 6, 23', swatch: '#020617' },
  charcoal: { label: 'Charcoal', rgb: '9, 9, 11', swatch: '#09090b' },
  ocean: { label: 'Ocean Blue', rgb: '12, 30, 62', swatch: '#0c1e3e' },
};

export const FOCAL_POINT_CLASS = {
  center: 'object-center',
  top: 'object-top',
  bottom: 'object-bottom',
  left: 'object-left',
  right: 'object-right',
};

export const ANIMATION_PRESETS = [
  { id: 'slide-up', label: 'Smooth Slide-Up Fade' },
  { id: 'word-reveal', label: 'Word-by-Word Reveal' },
  { id: 'blur-cinematic', label: 'Blur-In Cinematic' },
  { id: 'typewriter-flip', label: 'Typewriter / Flip' },
];

export default function HeroAnimatedTaglines({
  taglines = [],
  eyebrow = '',
  animation = 'slide-up',
  intervalMs = 4500,
  compact = false,
  activeIndex: controlledIndex,
  onSelectIndex,
  pauseOnHover = true,
}) {
  const prefersReducedMotion = useReducedMotion();
  const safeList = Array.isArray(taglines) && taglines.length > 0
    ? taglines.filter((t) => t && (t.primary || t.secondary || t.subtitle))
    : [];

  const [internalIndex, setInternalIndex] = useState(0);
  const [hovered, setHovered] = useState(false);

  const count = safeList.length;
  const activeIdx = count > 0
    ? ((controlledIndex !== undefined ? controlledIndex : internalIndex) % count)
    : 0;

  useEffect(() => {
    setInternalIndex(0);
  }, [count]);

  useEffect(() => {
    if (count <= 1 || controlledIndex !== undefined) return;
    if (pauseOnHover && hovered) return;
    const clamped = Math.max(3000, Math.min(12000, Number(intervalMs) || 4500));
    const id = setInterval(() => {
      setInternalIndex((prev) => (prev + 1) % count);
    }, clamped);
    return () => clearInterval(id);
  }, [count, intervalMs, hovered, pauseOnHover, controlledIndex]);

  if (count === 0) return null;

  const current = safeList[activeIdx] || safeList[0];
  const handleSelect = (idx) => {
    if (onSelectIndex) onSelectIndex(idx);
    else setInternalIndex(idx);
  };

  const primaryWords = String(current.primary || '').trim().split(/\s+/).filter(Boolean);
  const secondaryWords = String(current.secondary || '').trim().split(/\s+/).filter(Boolean);

  const headlineClass = compact
    ? 'text-lg sm:text-2xl font-black tracking-tight leading-[1.12]'
    : 'text-[1.75rem] min-[380px]:text-3xl sm:text-5xl md:text-6xl lg:text-[4.15rem] font-black tracking-tight leading-[1.09]';

  const subtitleClass = compact
    ? 'text-[11px] sm:text-xs text-white/90 font-medium max-w-md mx-auto leading-relaxed mt-1.5 drop-shadow-[0_1px_8px_rgba(0,0,0,0.45)]'
    : 'text-xs min-[380px]:text-[13px] sm:text-base md:text-lg text-white/90 font-medium max-w-2xl mx-auto leading-relaxed mt-3 sm:mt-4 drop-shadow-[0_1px_10px_rgba(0,0,0,0.45)] px-2';

  const primarySpanClass = 'block text-white drop-shadow-[0_3px_22px_rgba(0,0,0,0.55)]';
  const secondarySpanClass = 'block text-transparent bg-clip-text bg-gradient-to-r from-sky-300 via-blue-200 to-cyan-200 drop-shadow-[0_3px_20px_rgba(0,0,0,0.45)]';

  const renderAnimatedHeadline = () => {
    if (prefersReducedMotion) {
      return (
        <h1 className={headlineClass}>
          {current.primary && <span className={primarySpanClass}>{current.primary}</span>}
          {current.secondary && <span className={secondarySpanClass}>{current.secondary}</span>}
        </h1>
      );
    }

    if (animation === 'word-reveal') {
      return (
        <h1 className={headlineClass}>
          {primaryWords.length > 0 && (
            <span className="block">
              {primaryWords.map((word, wi) => (
                <motion.span
                  key={`p-${activeIdx}-${wi}`}
                  initial={{ opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.42, delay: wi * 0.06, ease: [0.22, 1, 0.36, 1] }}
                  className="inline-block mr-[0.26em] last:mr-0 text-white drop-shadow-[0_3px_22px_rgba(0,0,0,0.55)]"
                >
                  {word}
                </motion.span>
              ))}
            </span>
          )}
          {secondaryWords.length > 0 && (
            <span className="block">
              {secondaryWords.map((word, wi) => (
                <motion.span
                  key={`s-${activeIdx}-${wi}`}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.46,
                    delay: (primaryWords.length * 0.06) + (wi * 0.07),
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="inline-block mr-[0.26em] last:mr-0 text-transparent bg-clip-text bg-gradient-to-r from-sky-300 via-blue-200 to-cyan-200 drop-shadow-[0_3px_20px_rgba(0,0,0,0.45)]"
                >
                  {word}
                </motion.span>
              ))}
            </span>
          )}
        </h1>
      );
    }

    if (animation === 'blur-cinematic') {
      return (
        <motion.h1
          initial={{ opacity: 0, filter: 'blur(14px)', scale: 0.96 }}
          animate={{ opacity: 1, filter: 'blur(0px)', scale: 1 }}
          exit={{ opacity: 0, filter: 'blur(10px)', scale: 1.03 }}
          transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
          className={headlineClass}
        >
          {current.primary && <span className={primarySpanClass}>{current.primary}</span>}
          {current.secondary && <span className={secondarySpanClass}>{current.secondary}</span>}
        </motion.h1>
      );
    }

    if (animation === 'typewriter-flip') {
      return (
        <div style={{ perspective: '900px' }}>
          <motion.h1
            initial={{ opacity: 0, rotateX: -55, y: 12 }}
            animate={{ opacity: 1, rotateX: 0, y: 0 }}
            exit={{ opacity: 0, rotateX: 55, y: -12 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: 'center center' }}
            className={headlineClass}
          >
            {current.primary && <span className={primarySpanClass}>{current.primary}</span>}
            {current.secondary && <span className={secondarySpanClass}>{current.secondary}</span>}
          </motion.h1>
        </div>
      );
    }

    // Default: Smooth Slide-Up Fade
    return (
      <motion.h1
        initial={{ opacity: 0, y: 22 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -18 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        className={headlineClass}
      >
        {current.primary && <span className={primarySpanClass}>{current.primary}</span>}
        {current.secondary && <span className={secondarySpanClass}>{current.secondary}</span>}
      </motion.h1>
    );
  };

  return (
    <div
      className="w-full max-w-4xl mx-auto text-center"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {eyebrow && (
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className={`inline-flex items-center gap-1.5 rounded-full bg-white/15 backdrop-blur-md border border-white/25 text-white font-bold uppercase tracking-[0.14em] shadow-sm ${
            compact ? 'px-2.5 py-0.5 text-[9px] mb-2' : 'px-3.5 py-1 text-[10px] sm:text-[11px] mb-3.5 sm:mb-5'
          }`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-sky-300 animate-pulse" />
          <span>{eyebrow}</span>
        </motion.div>
      )}

      <div className={compact ? 'min-h-[68px] flex flex-col justify-center' : 'min-h-[118px] sm:min-h-[168px] md:min-h-[192px] flex flex-col justify-center'}>
        <AnimatePresence mode="wait">
          <motion.div
            key={`${activeIdx}-${animation}-${current.primary}-${current.secondary}`}
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
            transition={{ duration: 0.25 }}
          >
            {renderAnimatedHeadline()}
            {current.subtitle && (
              <motion.p
                initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: prefersReducedMotion ? 0 : 0.12 }}
                className={subtitleClass}
              >
                {current.subtitle}
              </motion.p>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {count > 1 && (
        <div
          className={`flex items-center justify-center gap-1.5 ${compact ? 'mt-2.5' : 'mt-4 sm:mt-6'}`}
          role="tablist"
          aria-label="Hero taglines"
        >
          {safeList.map((_, idx) => {
            const isActive = idx === activeIdx;
            return (
              <button
                key={idx}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-label={`Show tagline ${idx + 1}`}
                onClick={() => handleSelect(idx)}
                className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                  isActive
                    ? 'w-7 bg-white shadow-[0_0_10px_rgba(255,255,255,0.65)]'
                    : 'w-2 bg-white/40 hover:bg-white/70'
                }`}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
