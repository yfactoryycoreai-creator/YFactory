import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';

export interface SplashAnimationProps {
  onComplete?: () => void;
}

export default function SplashAnimation({ onComplete }: SplashAnimationProps) {
  const isNative = Capacitor.isNativePlatform();
  const [started, setStarted] = useState(isNative);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    let raf1 = 0;
    let raf2 = 0;
    let exitTimer: ReturnType<typeof setTimeout> | undefined;
    let doneTimer: ReturnType<typeof setTimeout> | undefined;

    if (isNative) {
      raf1 = requestAnimationFrame(() => {
        setStarted(true);
      });
      exitTimer = setTimeout(() => {
        setExiting(true);
      }, 600);
      doneTimer = setTimeout(() => {
        onComplete?.();
      }, 1000);
    } else {
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          setStarted(true);
          exitTimer = setTimeout(() => {
            setExiting(true);
          }, 1500);
          doneTimer = setTimeout(() => {
            onComplete?.();
          }, 1900);
        });
      });
    }

    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      if (exitTimer) clearTimeout(exitTimer);
      if (doneTimer) clearTimeout(doneTimer);
    };
  }, [isNative, onComplete]);

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 z-[9999] bg-[#080808] flex flex-col items-center justify-center select-none will-change-[transform,opacity] ${
        exiting
          ? `opacity-0 ${isNative ? 'scale-[1.04]' : 'scale-105'} pointer-events-none`
          : 'opacity-100 scale-100'
      }`}
      style={{
        transition:
          'transform 400ms cubic-bezier(0.16, 1, 0.3, 1), opacity 400ms ease-out',
      }}
    >
      <div className="relative flex flex-col items-center justify-center">
        {/* Soft golden ambient glow */}
        <div
          className="absolute -inset-12 rounded-full pointer-events-none will-change-[transform,opacity]"
          style={{
            background:
              'radial-gradient(circle, rgba(251, 191, 36, 0.22) 0%, rgba(245, 158, 11, 0.08) 45%, rgba(8, 8, 8, 0) 72%)',
            opacity: started ? 1 : 0,
            transform: started ? 'scale(1)' : 'scale(0.82)',
            transition: isNative
              ? 'opacity 500ms cubic-bezier(0.16, 1, 0.3, 1), transform 500ms cubic-bezier(0.16, 1, 0.3, 1)'
              : 'opacity 700ms cubic-bezier(0.16, 1, 0.3, 1) 750ms, transform 700ms cubic-bezier(0.16, 1, 0.3, 1) 750ms',
          }}
        />

        {/* Stylized golden/amber cursive Y SVG */}
        <svg
          viewBox="0 0 120 120"
          className="relative w-24 h-24 overflow-visible"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient
              id="yfactory-gold-stroke"
              x1="18"
              y1="18"
              x2="100"
              y2="104"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#FBBF24" />
              <stop offset="55%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#D97706" />
            </linearGradient>
            <radialGradient id="yfactory-spark-fill" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FEF3C7" />
              <stop offset="55%" stopColor="#FBBF24" />
              <stop offset="100%" stopColor="#F59E0B" />
            </radialGradient>
          </defs>

          {/* Cursive Y stroke (instant on native handoff, animated on web) */}
          <path
            d="M28 28 C32 22, 41 25, 44 37 L57 62 C59 66, 63 66, 66 61 L84 27 M84 27 C76 52, 66 80, 56 96 C51 103, 40 103, 37 96 C34 89, 43 81, 56 76"
            pathLength={100}
            stroke="url(#yfactory-gold-stroke)"
            strokeWidth="6.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={100}
            strokeDashoffset={isNative || started ? 0 : 100}
            style={{
              transition: isNative
                ? 'none'
                : 'stroke-dashoffset 650ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          />

          {/* Golden spark/dot (instant on native handoff, spring pop on web) */}
          <g
            className="will-change-[transform,opacity]"
            style={{
              transformOrigin: '92px 20px',
              opacity: isNative || started ? 1 : 0,
              transform: isNative || started ? 'scale(1)' : 'scale(0)',
              transition: isNative
                ? 'none'
                : 'transform 500ms cubic-bezier(0.34, 1.56, 0.64, 1) 450ms, opacity 350ms ease-out 450ms',
            }}
          >
            <circle cx="92" cy="20" r="6" fill="url(#yfactory-spark-fill)" />
            <path
              d="M92 8 L93.8 18.2 L104 20 L93.8 21.8 L92 32 L90.2 21.8 L80 20 L90.2 18.2 Z"
              fill="#FDE68A"
              opacity="0.9"
            />
          </g>
        </svg>

        {/* YFactory wordmark fading up cleanly */}
        <div
          className="mt-4 flex items-center gap-1.5 will-change-[transform,opacity]"
          style={{
            opacity: started ? 1 : 0,
            transform: started ? 'translateY(0)' : 'translateY(10px)',
            transition: isNative
              ? 'opacity 450ms cubic-bezier(0.16, 1, 0.3, 1) 60ms, transform 450ms cubic-bezier(0.16, 1, 0.3, 1) 60ms'
              : 'opacity 700ms cubic-bezier(0.16, 1, 0.3, 1) 750ms, transform 700ms cubic-bezier(0.16, 1, 0.3, 1) 750ms',
          }}
        >
          <span
            className="text-xl font-semibold tracking-[0.18em] uppercase bg-gradient-to-r from-[#FEF3C7] via-[#FBBF24] to-[#F59E0B] bg-clip-text text-transparent"
          >
            YFactory
          </span>
        </div>
      </div>
    </div>
  );
}
