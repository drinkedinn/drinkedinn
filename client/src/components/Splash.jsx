import { useState, useEffect } from 'react';
import { useTheme } from '../context/ThemeContext';

/* ── Gathering mark: three dots circling a centre, in the accent ───── */
function GatheringMark({ accent }) {
  const R = 30; // orbit radius
  return (
    <div style={{ width: 100, height: 100, position: 'relative', margin: '0 auto' }}>
      <style>{`
        @keyframes gatherOrbit { to { transform: rotate(360deg); } }
        @keyframes gatherPulse {
          0%, 100% { transform: translate(-50%, -50%) scale(0.8); opacity: 0.7; }
          50%      { transform: translate(-50%, -50%) scale(1);   opacity: 1; }
        }
      `}</style>
      <div style={{ position: 'absolute', inset: 0, animation: 'gatherOrbit 6s linear infinite' }}>
        {[0, 120, 240].map((deg, i) => {
          const rad = (deg - 90) * Math.PI / 180;
          return (
            <span key={deg} style={{
              position: 'absolute',
              left: 50 + R * Math.cos(rad), top: 50 + R * Math.sin(rad),
              width: 22, height: 22, borderRadius: '50%', background: accent,
              boxShadow: `0 0 18px ${accent}80`,
              animation: `gatherPulse 1.8s ease-in-out ${i * 0.3}s infinite`,
              transform: 'translate(-50%, -50%)',
            }} />
          );
        })}
      </div>
      <span style={{
        position: 'absolute', left: '50%', top: '50%', width: 12, height: 12,
        borderRadius: '50%', background: accent, opacity: 0.45,
        transform: 'translate(-50%, -50%)',
      }} />
    </div>
  );
}

/* ── Floating emoji particles ────────────────────────────────────────── */
const PARTICLES = ['✨','🌇','🍽️','🎶','👥','🧭','☕','🌙','🎉'];

function Particles() {
  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
      {PARTICLES.map((e, i) => (
        <div key={i} style={{
          position: 'absolute',
          left: `${8 + i * 10}%`,
          bottom: '-5%',
          fontSize: `${14 + (i % 3) * 8}px`,
          animation: `floatEmoji ${5 + i * 0.7}s ${i * 0.5}s linear infinite`,
          opacity: 0,
        }}>{e}</div>
      ))}
    </div>
  );
}

/* ── Splash Screen ───────────────────────────────────────────────────── */
export default function Splash({ onDone }) {
  const { t } = useTheme();
  const [visible, setVisible] = useState(true);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    // Animate progress bar
    const inc = setInterval(() => {
      setProgress(p => {
        if (p >= 100) { clearInterval(inc); return 100; }
        return p + (p < 70 ? 3 : p < 90 ? 1.5 : 0.8);
      });
    }, 40);
    const timer = setTimeout(() => {
      setVisible(false);
      setTimeout(onDone, 500);
    }, 2600);
    return () => { clearTimeout(timer); clearInterval(inc); };
  }, []);

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 9999,
      background: `radial-gradient(ellipse at 50% 60%, ${t.accent}18 0%, ${t.bg} 70%)`,
      display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center',
      transition: 'opacity 0.5s ease', opacity: visible ? 1 : 0,
      pointerEvents: visible ? 'all' : 'none',
      overflow: 'hidden',
    }}>
      <Particles />

      {/* Pulse rings behind the mark */}
      {[1, 2].map(i => (
        <div key={i} style={{
          position: 'absolute',
          width: 160, height: 160,
          borderRadius: '50%',
          border: `2px solid ${t.accent}`,
          animation: `pulseRing 2.2s ${i * 0.7}s ease-out infinite`,
          pointerEvents: 'none',
        }} />
      ))}

      {/* Mark */}
      <div style={{ position: 'relative', zIndex: 1, marginBottom: 28 }}>
        <GatheringMark accent={t.accent} />
      </div>

      {/* Brand text */}
      <div style={{ textAlign: 'center', position: 'relative', zIndex: 1 }}>
        <div style={{
          fontSize: 28, fontWeight: 800, letterSpacing: '-0.5px',
          color: t.text, marginBottom: 4,
          textShadow: `0 0 40px ${t.accent}60`,
        }}>
          DrinkedInn
        </div>
        <div style={{ color: t.textMuted, fontSize: 13, fontStyle: 'italic', letterSpacing: '0.3px' }}>
          Your people. Your places. Your stories.
        </div>
      </div>

      {/* Progress bar */}
      <div style={{
        position: 'relative', zIndex: 1,
        marginTop: 36, width: 180,
        height: 3, background: t.border, borderRadius: 99, overflow: 'hidden',
      }}>
        <div style={{
          height: '100%',
          width: `${Math.min(progress, 100)}%`,
          background: `linear-gradient(90deg, ${t.accent}, #f0c060)`,
          borderRadius: 99,
          transition: 'width 0.05s linear',
          boxShadow: `0 0 8px ${t.accent}`,
        }} />
      </div>
    </div>
  );
}
