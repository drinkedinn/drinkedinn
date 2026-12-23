import Avatar from "./Avatar";
import { useState, useEffect } from 'react';
import api from '../api';
import { useTheme } from '../context/ThemeContext';

export default function RightSidebar({ onUserClick, onHashtagClick }) {
  const { t } = useTheme();
  const [trending, setTrending] = useState([]);
  const [suggestions, setSuggestions] = useState([]);
  const [places, setPlaces] = useState([]);

  useEffect(() => {
    api.get('/posts/trending').then(r => setTrending(r.data)).catch(() => {});
    api.get('/users/suggestions').then(r => setSuggestions(r.data)).catch(() => {});
    // Real places from the directory: ones you haven't saved, most visited first.
    api.get('/places').then(r => {
      const list = Array.isArray(r.data) ? r.data : [];
      const picks = list
        .filter(p => !p.saved)
        .sort((a, b) => (b.visit_count || 0) - (a.visit_count || 0))
        .slice(0, 3);
      setPlaces(picks);
    }).catch(() => {});
  }, []);

  const toggleConnect = async (user) => {
    const { data } = await api.post(`/users/${user.id}/connect`);
    setSuggestions(prev => prev.map(u => u.id === user.id ? { ...u, is_connected: data.connected ? 1 : 0 } : u));
  };

  const cardStyle = {
    background: t.card, borderRadius: 16, padding: 16,
    border: `1px solid ${t.border}`, boxShadow: t.shadow,
    transition: 'background 0.3s, border-color 0.3s',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Trending */}
      <div style={cardStyle}>
        <div style={{ fontSize: 12, color: t.textMuted, fontWeight: 600, marginBottom: 12, textTransform: 'uppercase', letterSpacing: 0.5 }}>Trending 🔥</div>
        {trending.length === 0 && <div style={{ color: t.textFaint, fontSize: 13, padding: '8px 0' }}>No trending hashtags yet…</div>}
        {trending.map((item, i) => (
          <div key={item.tag} onClick={() => onHashtagClick?.(item.tag)} style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            padding: '8px 0', borderBottom: i < trending.length - 1 ? `1px solid ${t.borderSub}` : 'none',
            cursor: 'pointer', transition: 'padding-left 0.2s',
          }}
            onMouseEnter={e => e.currentTarget.style.paddingLeft = '6px'}
            onMouseLeave={e => e.currentTarget.style.paddingLeft = '0'}
          >
            <div>
              <div style={{ color: t.link, fontWeight: 600, fontSize: 14 }}>{item.tag}</div>
              <div style={{ color: t.textFaint, fontSize: 12 }}>{item.count} posts</div>
            </div>
            <span style={{ color: t.textFaint, fontSize: 18 }}>›</span>
          </div>
        ))}
      </div>

      {/* Suggestions */}
      <div style={cardStyle}>
        <div style={{ fontSize: 12, color: t.textMuted, fontWeight: 600, marginBottom: 12, textTransform: 'uppercase', letterSpacing: 0.5 }}>People you may know 👥</div>
        {suggestions.length === 0 && <div style={{ color: t.textFaint, fontSize: 13 }}>Loading…</div>}
        {suggestions.map(s => (
          <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
            <Avatar src={s.avatar} name={s.name} size={42} onClick={() => onUserClick?.(s.id)} style={{
              border: `2px solid ${t.border}`, cursor: 'pointer',
            }} />
            <div style={{ flex: 1, minWidth: 0 }} onClick={() => onUserClick?.(s.id)}>
              <div style={{ fontWeight: 600, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', cursor: 'pointer', color: t.text }}>{s.name}</div>
              <div style={{ color: t.textFaint, fontSize: 11 }}>{s.mutual > 0 ? `${s.mutual} mutual connection${s.mutual === 1 ? '' : 's'}` : 'New on DrinkedInn'}</div>
            </div>
            <button onClick={() => toggleConnect(s)} style={{
              background: s.is_connected ? t.cardAlt : t.accentSoft,
              border: `1.5px solid ${s.is_connected ? t.border : t.accent + '80'}`,
              borderRadius: 16, padding: '5px 12px',
              color: s.is_connected ? t.textMuted : t.accent,
              fontSize: 12, fontWeight: 600, cursor: 'pointer', transition: 'all 0.2s',
            }}
              onMouseEnter={e => { e.currentTarget.style.background = s.is_connected ? t.dangerBg : t.accentSoftHover; }}
              onMouseLeave={e => { e.currentTarget.style.background = s.is_connected ? t.cardAlt : t.accentSoft; }}
            >
              {s.is_connected ? '✓ Added' : '+ Add'}
            </button>
          </div>
        ))}
      </div>

      {/* Tonight's Vibe */}
      <div style={{
        background: t.vibeBg, borderRadius: 16, padding: 16,
        border: `1px solid ${t.vibeBorder}`, boxShadow: t.shadow,
        transition: 'background 0.3s',
      }}>
        <div style={{ fontSize: 12, color: t.accent, fontWeight: 600, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 }}>Tonight's Vibe 🌙</div>
        <div style={{ fontSize: 28, marginBottom: 6 }}>🌙🎶✨</div>
        <div style={{ fontSize: 14, color: t.text, fontWeight: 600 }}>Late-night jazz</div>
        <div style={{ fontSize: 12, color: t.textMuted, marginTop: 4 }}>Share where tonight takes you</div>
        <button onClick={() => onHashtagClick?.('#jazz')} style={{
          marginTop: 12, width: '100%',
          background: 'linear-gradient(135deg, #f5a623, #ffcc5c)',
          border: 'none', borderRadius: 20, padding: '8px',
          color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer',
          boxShadow: '0 4px 12px rgba(245,166,35,0.3)', transition: 'opacity 0.2s',
        }}
          onMouseEnter={e => e.currentTarget.style.opacity = '0.9'}
          onMouseLeave={e => e.currentTarget.style.opacity = '1'}
        >
          Join the Vibe
        </button>
      </div>

      {/* Places to try */}
      {places.length > 0 && (
        <div style={cardStyle}>
          <div style={{ fontSize: 12, color: t.textMuted, fontWeight: 600, marginBottom: 12, textTransform: 'uppercase', letterSpacing: 0.5 }}>Places to try 📍</div>
          {places.map((pl, i) => (
            <div key={pl.id} style={{ display: 'flex', gap: 10, padding: '8px 0', borderBottom: i < places.length - 1 ? `1px solid ${t.borderSub}` : 'none', alignItems: 'center' }}>
              {pl.cover_url ? (
                <img src={pl.cover_url} alt="" style={{ width: 36, height: 36, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }}
                  onError={e => { e.currentTarget.style.display = 'none'; }} />
              ) : (
                <div style={{ width: 36, height: 36, borderRadius: 8, background: t.cardAlt, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, flexShrink: 0 }}>📍</div>
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 13, color: t.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{pl.name}</div>
                <div style={{ fontSize: 11, color: t.textFaint }}>{[pl.category, pl.city].filter(Boolean).join(' · ')}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div style={{ fontSize: 11, color: t.textFaint, lineHeight: 1.6, padding: '0 4px' }}>
        DrinkedInn · About · Privacy · No Business Talk Policy 🚫💼<br />
        DrinkedInn Corp © 2024
      </div>
    </div>
  );
}
