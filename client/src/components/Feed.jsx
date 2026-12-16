import { useState, useEffect } from 'react';
import api from '../api';
import { useTheme } from '../context/ThemeContext';
import PostCard from './PostCard';

/* ── Feed loader: three dots gathering, in the accent colour ───────── */
function FeedLoader({ t }) {
  return (
    <div role="status" aria-label="Loading your feed" style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      padding: '28px 0 8px', gap: 14,
    }}>
      <style>{`
        @keyframes feedDot {
          0%, 80%, 100% { transform: scale(0.55); opacity: 0.35; }
          40%           { transform: scale(1);    opacity: 1; }
        }
      `}</style>
      <div style={{ display: 'flex', gap: 10 }}>
        {[0, 1, 2].map(i => (
          <span key={i} style={{
            width: 14, height: 14, borderRadius: '50%', background: t.accent,
            animation: `feedDot 1.2s ease-in-out ${i * 0.16}s infinite`,
          }} />
        ))}
      </div>
      <div style={{ fontSize: 13, color: t.textMuted, fontWeight: 600 }}>Gathering moments…</div>
    </div>
  );
}

// Keyed by the TAB ID the app passes as `mode` (App.jsx TABS / Navbar), not by
// the API path. These disagreed: the tab is 'cheers' everywhere, the key was
// 'cheered', so the lookup missed, fell through to the '/posts' default, and
// the Cheers tab quietly rendered the ordinary home feed while its header still
// said "Posts You Cheered".
const ENDPOINTS = {
  home: '/posts',
  explore: '/posts/explore',
  trips: '/posts/trips',
  cheers: '/posts/cheered',
};

const EMPTY_MESSAGES = {
  home: { icon: '✨', text: 'No moments yet. Be the first to share one!' },
  explore: { icon: '🔥', text: 'Nothing trending yet. Share a moment and start something!' },
  trips: { icon: '✈️', text: 'No travel moments yet. Tag a location in your next post!' },
  cheers: { icon: '❤️', text: "You haven't cheered any posts yet. Go explore and find something you love!" },
  hashtag: { icon: '#️⃣', text: 'No posts with this hashtag yet.' },
};

export default function Feed({ mode = 'home', hashtag = null, onUserClick, refresh }) {
  const { t } = useTheme();
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [potd, setPotd] = useState(null);

  const load = async () => {
    setLoading(true);
    try {
      const url = hashtag
        ? `/posts/hashtag/${encodeURIComponent(hashtag.replace('#', ''))}`
        : (ENDPOINTS[mode] || '/posts');
      const { data } = await api.get(url);
      setPosts(data);
      // Load Moment of the Day for home feed
      if (mode === 'home' && !hashtag) {
        try { const r = await api.get('/featured/potd'); setPotd(r.data); } catch {}
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [mode, hashtag, refresh]);

  const handleDelete = id => setPosts(p => p.filter(post => post.id !== id));

  const emptyMsg = EMPTY_MESSAGES[hashtag ? 'hashtag' : mode] || EMPTY_MESSAGES.home;

  if (loading) return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <FeedLoader t={t} />
      {/* Skeleton cards */}
      {[1, 2, 3].map(i => (
        <div key={i} className="skeleton-3d" style={{
          background: t.card, borderRadius: 16, border: `1px solid ${t.border}`,
          boxShadow: t.shadow, overflow: 'hidden', padding: 20,
          animationDelay: `${i * 0.18}s`,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
            <div style={{ width: 44, height: 44, borderRadius: '50%', background: t.border }} />
            <div style={{ flex: 1 }}>
              <div style={{ height: 12, borderRadius: 6, background: t.border, marginBottom: 6, width: '40%' }} />
              <div style={{ height: 10, borderRadius: 6, background: t.border, width: '25%' }} />
            </div>
          </div>
          {[100, 85, 65].map((w, j) => (
            <div key={j} style={{ height: 11, borderRadius: 6, background: t.border, marginBottom: 8, width: `${w}%` }} />
          ))}
          <div style={{ display: 'flex', gap: 16, marginTop: 16 }}>
            {[60, 60, 50].map((w, j) => (
              <div key={j} style={{ height: 10, borderRadius: 6, background: t.border, width: w }} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );

  if (!posts.length) return (
    <div style={{
      background: t.card, borderRadius: 16, border: `1px solid ${t.border}`,
      padding: 40, textAlign: 'center', color: t.textMuted, boxShadow: t.shadow,
      transition: 'background 0.3s',
    }}>
      <div style={{ fontSize: 48, marginBottom: 12 }}>{emptyMsg.icon}</div>
      <div style={{ fontSize: 16 }}>{emptyMsg.text}</div>
    </div>
  );

  return (
    <div>
      {/* Moment of the Day */}
      {potd && mode === 'home' && (
        <div style={{
          background: `linear-gradient(135deg, ${t.accent}15, ${t.accent}08)`,
          border: `1.5px solid ${t.accent}44`,
          borderRadius: 16, marginBottom: 16, overflow: 'hidden',
        }}>
          <div style={{ padding: '10px 20px 0', display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 18 }}>🏆</span>
            <span style={{ fontWeight: 700, fontSize: 13, color: t.accent, letterSpacing: 0.5, textTransform: 'uppercase' }}>Moment of the Day</span>
          </div>
          <PostCard post={potd} onUserClick={onUserClick} onDelete={handleDelete} style={{ border: 'none', marginBottom: 0, boxShadow: 'none', background: 'transparent' }} />
        </div>
      )}
      {posts.map(post => (
        <PostCard key={post.id} post={post} onUserClick={onUserClick} onDelete={handleDelete} />
      ))}
    </div>
  );
}
