import { useState, useRef } from 'react';
import api from '../api';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { INTERESTS, MIN_INTERESTS, parseInterests } from '../lib/interests';


export default function OnboardingModal({ onDone }) {
  const { user, refreshUser } = useAuth();
  const { t } = useTheme();
  const [step, setStep] = useState(1); // 1=welcome, 2=profile, 3=interests
  const [name, setName] = useState(user?.name || '');
  // Both defaults read as "no title yet". The 🥃 one was the registration
  // fallback before the rebrand, and some members still have it stored.
  const [title, setTitle] = useState(
    ['DrinkedInn Member', 'DrinkedInn Member 🥃'].includes(user?.title) ? '' : (user?.title || '')
  );
  const [bio, setBio] = useState(user?.bio || '');
  const [error, setError] = useState('');
  const [avatar, setAvatar] = useState(user?.avatar || '');
  const [interests, setInterests] = useState(() => parseInterests(user?.interests));
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef();

  const uploadAvatar = async file => {
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const { data } = await api.post('/upload', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      setAvatar(data.url);
    } catch {}
    finally { setUploading(false); }
  };

  const toggleInterest = key => {
    setInterests(prev => (prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]));
  };

  const finish = async () => {
    setSaving(true);
    setError('');
    try {
      // Interests first: if that call fails the account is not yet onboarded,
      // so the modal comes back instead of the picks being silently lost.
      if (interests.length) {
        // home_city is passed through because this endpoint overwrites it.
        await api.post('/onboarding/interests', { interests, home_city: user?.home_city || '' });
      }
      await api.put('/users/me', {
        name: name.trim() || user?.name,
        title: title.trim() || 'DrinkedInn Member',
        bio, avatar, onboarded: true,
      });
      await refreshUser();
      onDone();
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not finish setting up. Please try again.');
    } finally { setSaving(false); }
  };

  const inputStyle = {
    width: '100%', background: t.inputBg, border: `1.5px solid ${t.border}`,
    borderRadius: 12, padding: '10px 16px', color: t.text,
    fontSize: 14, outline: 'none', fontFamily: 'Inter, sans-serif',
    transition: 'border-color 0.2s', boxSizing: 'border-box',
  };

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 2000,
      background: t.overlay, backdropFilter: 'blur(8px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20,
    }}>
      <div className="popIn" style={{
        background: t.card, borderRadius: 24, padding: 32,
        width: '100%', maxWidth: 500, border: `1px solid ${t.border}`,
        boxShadow: t.shadowLg,
      }}>
        {/* Progress dots */}
        <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginBottom: 28 }}>
          {[1, 2, 3].map(i => (
            <div key={i} style={{
              width: i === step ? 24 : 8, height: 8, borderRadius: 4,
              background: i <= step ? t.accent : t.border,
              transition: 'all 0.3s',
            }} />
          ))}
        </div>

        {/* Step 1: Welcome */}
        {step === 1 && (
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 56, marginBottom: 16 }}>✨</div>
            <h2 style={{ color: t.text, fontSize: 24, fontWeight: 800, margin: '0 0 12px' }}>
              Welcome to DrinkedInn!
            </h2>
            <p style={{ color: t.textMuted, fontSize: 15, lineHeight: 1.6, margin: '0 0 8px' }}>
              Stories start here.
            </p>
            <p style={{ color: t.textSub, fontSize: 14, lineHeight: 1.6, margin: '0 0 32px' }}>
              Your people. Your places. Your stories.<br />
              Keep the nights worth remembering. 🎉
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button onClick={() => setStep(2)} style={{
                background: 'linear-gradient(135deg, #f5a623, #ffcc5c)',
                border: 'none', borderRadius: 20, padding: '14px',
                color: '#fff', fontWeight: 700, fontSize: 16, cursor: 'pointer',
                boxShadow: '0 4px 16px rgba(245,166,35,0.4)',
              }}>
                Set Up My Profile →
              </button>
              <button onClick={finish} style={{
                background: 'none', border: 'none', color: t.textMuted,
                fontSize: 13, cursor: 'pointer', padding: '8px',
              }}>
                Skip for now
              </button>
            </div>
          </div>
        )}

        {/* Step 2: Profile info */}
        {step === 2 && (
          <div>
            <h2 style={{ color: t.text, fontSize: 20, fontWeight: 700, margin: '0 0 4px' }}>Your Profile</h2>
            <p style={{ color: t.textMuted, fontSize: 13, margin: '0 0 24px' }}>Tell the community who you are</p>

            {/* Avatar */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20 }}>
              <div style={{ position: 'relative', flexShrink: 0 }}>
                <img src={avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${user?.name}`} alt=""
                  style={{ width: 64, height: 64, borderRadius: '50%', border: `3px solid ${t.accent}`, objectFit: 'cover' }}
                  onError={e => { e.target.src = `https://api.dicebear.com/7.x/avataaars/svg?seed=${user?.name}`; }}
                />
                <button onClick={() => fileRef.current?.click()} style={{
                  position: 'absolute', bottom: 0, right: 0,
                  background: t.accent, border: 'none', borderRadius: '50%',
                  width: 22, height: 22, color: '#fff', cursor: 'pointer', fontSize: 11,
                }}>✎</button>
              </div>
              <div style={{ flex: 1 }}>
                <button onClick={() => fileRef.current?.click()} style={{
                  background: t.accentSoft, border: `1px solid ${t.accent}`,
                  borderRadius: 20, padding: '6px 16px', color: t.accent,
                  fontSize: 12, fontWeight: 600, cursor: 'pointer',
                }}>{uploading ? 'Uploading…' : '📸 Upload Photo'}</button>
              </div>
              <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }}
                onChange={e => uploadAvatar(e.target.files[0])} />
            </div>

            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 12, color: t.textMuted, fontWeight: 600, display: 'block', marginBottom: 6 }}>Your Name</label>
              <input value={name} onChange={e => setName(e.target.value)} placeholder="Full name"
                style={inputStyle}
                onFocus={e => e.target.style.borderColor = t.accent}
                onBlur={e => e.target.style.borderColor = t.border}
              />
            </div>
            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 12, color: t.textMuted, fontWeight: 600, display: 'block', marginBottom: 6 }}>Title / Role</label>
              <input value={title} onChange={e => setTitle(e.target.value)}
                placeholder="e.g. CFO @ Boring Corp | Chief Fun Officer"
                style={inputStyle}
                onFocus={e => e.target.style.borderColor = t.accent}
                onBlur={e => e.target.style.borderColor = t.border}
              />
            </div>
            <div style={{ marginBottom: 24 }}>
              <label style={{ fontSize: 12, color: t.textMuted, fontWeight: 600, display: 'block', marginBottom: 6 }}>Bio <span style={{ fontWeight: 400 }}>(optional)</span></label>
              <textarea value={bio} onChange={e => setBio(e.target.value)}
                placeholder="What kind of nights do you love? Favourite places, people you go with, what you're always looking for…"
                style={{ ...inputStyle, minHeight: 70, resize: 'vertical', lineHeight: 1.5 }}
                onFocus={e => e.target.style.borderColor = t.accent}
                onBlur={e => e.target.style.borderColor = t.border}
              />
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={() => setStep(1)} style={{ flex: 1, background: t.cardAlt, border: `1px solid ${t.border}`, borderRadius: 20, padding: '12px', color: t.textMuted, cursor: 'pointer', fontWeight: 600 }}>← Back</button>
              <button onClick={() => setStep(3)} style={{
                flex: 2, background: 'linear-gradient(135deg, #f5a623, #ffcc5c)',
                border: 'none', borderRadius: 20, padding: '12px',
                color: '#fff', fontWeight: 700, cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(245,166,35,0.35)',
              }}>Next: Interests →</button>
            </div>
          </div>
        )}

        {/* Step 3: Interests */}
        {step === 3 && (
          <div>
            <h2 style={{ color: t.text, fontSize: 20, fontWeight: 700, margin: '0 0 4px' }}>What are you into?</h2>
            <p style={{ color: t.textMuted, fontSize: 13, margin: '0 0 20px' }}>
              Pick at least {MIN_INTERESTS}. We'll use them to fill your feed with people and places you'll like.
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 24 }}>
              {INTERESTS.map(({ key, label, emoji }) => {
                const selected = interests.includes(key);
                return (
                  <button key={key} onClick={() => toggleInterest(key)} style={{
                    display: 'flex', alignItems: 'center', gap: 6,
                    padding: '8px 14px', borderRadius: 20, fontSize: 13,
                    background: selected ? t.accentSoft : t.cardAlt,
                    border: `1.5px solid ${selected ? t.accent : t.border}`,
                    color: selected ? t.accent : t.textSub,
                    fontWeight: selected ? 700 : 500, cursor: 'pointer',
                    transition: 'all 0.15s',
                  }}>
                    <span style={{ fontSize: 16 }}>{emoji}</span>{label}
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={() => setStep(2)} style={{ flex: 1, background: t.cardAlt, border: `1px solid ${t.border}`, borderRadius: 20, padding: '12px', color: t.textMuted, cursor: 'pointer', fontWeight: 600 }}>← Back</button>
              <button onClick={finish} disabled={saving || interests.length < MIN_INTERESTS} style={{
                flex: 2, background: 'linear-gradient(135deg, #f5a623, #ffcc5c)',
                border: 'none', borderRadius: 20, padding: '12px',
                color: '#fff', fontWeight: 700,
                cursor: saving ? 'wait' : interests.length < MIN_INTERESTS ? 'not-allowed' : 'pointer',
                opacity: interests.length < MIN_INTERESTS ? 0.5 : 1,
                boxShadow: '0 4px 12px rgba(245,166,35,0.35)',
              }}>
                {saving ? 'Setting up…'
                  : interests.length < MIN_INTERESTS ? `Pick ${MIN_INTERESTS - interests.length} more`
                  : "✨ Let's go!"}
              </button>
            </div>
          </div>
        )}
        {error && (
          <div role="alert" style={{ marginTop: 14, color: '#e5484d', fontSize: 13, textAlign: 'center' }}>{error}</div>
        )}
      </div>
    </div>
  );
}
