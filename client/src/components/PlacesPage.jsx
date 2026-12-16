// Places: where you've been, where you're going, what you thought of it.
//
// Replaces two pages that no longer had a backend: "My Bar" (ratings with
// nose/palate/finish, a bottle collection, a drinks bucket list) and "World
// Whiskeys". The routes they called were repointed at places — /collection is
// place_visits, /bucketlist is saved_places, /ratings is place_ratings — so the
// old pages rendered fields (distillery, vintage, drink_name) that never came
// back. This page reads the shapes those routes actually return.
import { useState, useEffect, useCallback, useRef } from 'react';
import api from '../api';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

// Same buckets as mobile/src/components/places/placeUtils.js. A venue still
// gets an icon, but never a glass or a bottle.
const CATEGORY_ICONS = [
  [/coffee|caf[eé]|espresso|roast/i, '☕'],
  [/rooftop|view|lookout|miradouro|terrace|sunset/i, '🌇'],
  [/wine|vineyard|winery|cellar|enoteca|brew|beer|tap ?room|pub|bar|lounge|cantina|izakaya/i, '🏢'],
  [/club|music|live|venue|dance/i, '🎶'],
  [/restaurant|kitchen|bistro|trattoria|diner|eatery|food/i, '🍽️'],
  [/hotel|inn|resort|lodge|hostel/i, '🛏️'],
  [/beach|island|coast|promenade/i, '🏖️'],
  [/park|garden|trail|mountain/i, '🌳'],
  [/museum|gallery|theat/i, '🎨'],
  [/market|shop|store/i, '🛍️'],
];
const iconFor = (category) => {
  const c = String(category || '');
  for (const [re, icon] of CATEGORY_ICONS) if (re.test(c)) return icon;
  return '📍';
};

const fmtDate = (iso) => {
  if (!iso) return '';
  const d = new Date(String(iso).replace(' ', 'T') + (String(iso).includes('Z') ? '' : 'Z'));
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};
const where = (p) => [p.category, [p.city, p.country].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
const errMsg = (e, fallback) => e?.response?.data?.error || fallback;

function Stars({ value, onChange, t, size = 18 }) {
  return (
    <div style={{ display: 'flex', gap: 2 }} role={onChange ? 'radiogroup' : undefined} aria-label="Rating">
      {[1, 2, 3, 4, 5].map((v) => (
        <button
          key={v}
          type="button"
          aria-label={`${v} star${v > 1 ? 's' : ''}`}
          onClick={onChange ? () => onChange(v) : undefined}
          disabled={!onChange}
          style={{
            background: 'none', border: 'none', padding: 0, fontSize: size, lineHeight: 1,
            cursor: onChange ? 'pointer' : 'default',
            color: value >= v ? t.accent : t.border,
          }}
        >★</button>
      ))}
    </div>
  );
}

function PlaceThumb({ place, t }) {
  return place.cover_url ? (
    <img
      src={place.cover_url}
      alt=""
      loading="lazy"
      style={{ width: 52, height: 52, borderRadius: 12, objectFit: 'cover', flexShrink: 0, background: t.inputBg }}
    />
  ) : (
    <div style={{
      width: 52, height: 52, borderRadius: 12, flexShrink: 0, background: t.accentSoft,
      display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24,
    }}>{iconFor(place.category)}</div>
  );
}

function Empty({ icon, title, body, t }) {
  return (
    <div style={{ textAlign: 'center', padding: '36px 16px', color: t.textMuted }}>
      <div style={{ fontSize: 36, marginBottom: 8 }}>{icon}</div>
      <div style={{ fontWeight: 700, color: t.text, marginBottom: 4 }}>{title}</div>
      <div style={{ fontSize: 13 }}>{body}</div>
    </div>
  );
}

// Search existing places and act on one: been, save, rate.
function AddPlace({ t, onChanged }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const [rating, setRating] = useState(null); // { place, value, note }
  const [busy, setBusy] = useState(null);     // `${action}:${placeId}`
  const [done, setDone] = useState({});       // placeId -> message
  const seq = useRef(0);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      // Bump the sequence so a request already in flight is ignored when it
      // lands, instead of filling the list under an emptied search box.
      seq.current += 1;
      setResults([]); setError(''); setSearching(false);
      return undefined;
    }
    const mine = ++seq.current;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const { data } = await api.get(`/places?q=${encodeURIComponent(term)}`);
        if (mine === seq.current) { setResults(Array.isArray(data) ? data.slice(0, 8) : []); setError(''); }
      } catch (e) {
        if (mine === seq.current) setError(errMsg(e, 'Search failed. Try again.'));
      } finally {
        if (mine === seq.current) setSearching(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [q]);

  const act = async (action, place, run, message) => {
    setBusy(`${action}:${place.id}`); setError('');
    try {
      await run();
      setDone((d) => ({ ...d, [place.id]: message }));
      onChanged();
      return true;
    } catch (e) {
      setError(errMsg(e, 'That did not work. Try again.'));
      return false;
    } finally {
      setBusy(null);
    }
  };

  const btn = (active) => ({
    padding: '6px 10px', borderRadius: 999, fontSize: 12, fontWeight: 600, cursor: 'pointer',
    border: `1px solid ${active ? t.accent : t.border}`, background: active ? t.accentSoft : 'none',
    color: active ? t.accent : t.textMuted, whiteSpace: 'nowrap',
  });

  return (
    <div style={{ background: t.card, borderRadius: 16, padding: 16, border: `1px solid ${t.border}`, marginBottom: 16 }}>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Find a place: a name, a city, a kind of place…"
        aria-label="Search places"
        style={{
          width: '100%', boxSizing: 'border-box', padding: '11px 14px', borderRadius: 12, fontSize: 14,
          border: `1.5px solid ${t.border}`, background: t.inputBg, color: t.text, outline: 'none', fontFamily: 'inherit',
        }}
      />
      {searching && <div style={{ fontSize: 12, color: t.textMuted, marginTop: 8 }}>Searching…</div>}
      {error && <div role="alert" style={{ fontSize: 12, color: '#e5484d', marginTop: 8 }}>{error}</div>}
      {!searching && q.trim().length >= 2 && results.length === 0 && !error && (
        <div style={{ fontSize: 12, color: t.textMuted, marginTop: 8 }}>
          No places match “{q.trim()}”. New places can be added from the mobile app.
        </div>
      )}
      {results.map((p) => (
        <div key={p.id} style={{ padding: '10px 0', borderTop: `1px solid ${t.border}`, marginTop: 10 }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <PlaceThumb place={p} t={t} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700, color: t.text, fontSize: 14 }}>{p.name}</div>
              <div style={{ fontSize: 12, color: t.textMuted }}>{where(p)}</div>
              {done[p.id] && <div style={{ fontSize: 12, color: t.accent, marginTop: 2 }}>{done[p.id]}</div>}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
            <button style={btn(false)} disabled={!!busy}
              onClick={() => act('been', p, () => api.post('/collection', { place_id: p.id }), 'Added to places you’ve been')}>
              {busy === `been:${p.id}` ? '…' : '✓ Been here'}
            </button>
            <button style={btn(false)} disabled={!!busy}
              onClick={() => act('save', p, () => api.post('/bucketlist', { place_id: p.id }), 'Saved for later')}>
              {busy === `save:${p.id}` ? '…' : '📌 Save'}
            </button>
            <button style={btn(rating?.place.id === p.id)} disabled={!!busy}
              onClick={() => setRating(rating?.place.id === p.id ? null : { place: p, value: 0, note: '' })}>
              ★ Rate
            </button>
          </div>
          {rating?.place.id === p.id && (
            <div style={{ marginTop: 10, display: 'grid', gap: 8 }}>
              <Stars value={rating.value} onChange={(v) => setRating((r) => ({ ...r, value: v }))} t={t} size={22} />
              <textarea
                value={rating.note}
                maxLength={500}
                onChange={(e) => setRating((r) => ({ ...r, note: e.target.value }))}
                placeholder="What made it worth going? (optional)"
                rows={2}
                style={{
                  width: '100%', boxSizing: 'border-box', padding: 10, borderRadius: 10, fontSize: 13,
                  border: `1.5px solid ${t.border}`, background: t.inputBg, color: t.text, resize: 'vertical', fontFamily: 'inherit',
                }}
              />
              <button
                disabled={!rating.value || !!busy}
                onClick={() => act('rate', p, () => api.post('/ratings', { place_id: p.id, rating: rating.value, note: rating.note }), `Rated ${rating.value}/5`).then((ok) => { if (ok) setRating(null); })}
                style={{ ...btn(true), justifySelf: 'start', opacity: rating.value ? 1 : 0.5 }}
              >{busy === `rate:${p.id}` ? 'Saving…' : 'Save rating'}</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export default function PlacesPage({ userId, onBack }) {
  const { user } = useAuth();
  const { t } = useTheme();
  const uid = userId || user?.id;
  const isMe = !userId || String(userId) === String(user?.id);

  const [tab, setTab] = useState('been');
  const [been, setBeen] = useState(null);
  const [saved, setSaved] = useState(null);
  const [rated, setRated] = useState(null);
  const [badges, setBadges] = useState(null);
  const [errors, setErrors] = useState({});
  const [showAdd, setShowAdd] = useState(false);

  // Each list fails on its own: a broken ratings call should say so, not leave
  // an empty tab that reads as "you've rated nothing".
  const load = useCallback(() => {
    if (!uid) return;
    const get = (key, url, set) =>
      api.get(url)
        .then((r) => { set(r.data); setErrors((e) => ({ ...e, [key]: '' })); })
        .catch((e) => setErrors((x) => ({ ...x, [key]: errMsg(e, 'Could not load this list.') })));
    get('been', `/collection?user_id=${uid}`, setBeen);
    get('saved', `/bucketlist?user_id=${uid}`, setSaved);
    get('rated', `/ratings?user_id=${uid}`, setRated);
    get('badges', `/badges/${uid}`, setBadges);
  }, [uid]);

  useEffect(() => { load(); }, [load]);

  const run = async (fn, fallback) => {
    try { await fn(); load(); } catch (e) { setErrors((x) => ({ ...x, [tab]: errMsg(e, fallback) })); }
  };

  const removeBeen = (p) => {
    const n = p.visit_count > 1 ? ` and all ${p.visit_count} visits` : '';
    if (!window.confirm(`Remove ${p.name}${n} from places you've been?`)) return;
    run(() => api.delete(`/collection/${p.place_id}`), 'Could not remove that place.');
  };
  const markBeen = (p) => run(() => api.patch(`/bucketlist/${p.place_id}/check`), 'Could not mark that as been.');
  const unsave = (p) => run(() => api.delete(`/bucketlist/${p.place_id}`), 'Could not remove that place.');
  const unrate = (r) => {
    if (!window.confirm(`Delete your rating for ${r.place_name}?`)) return;
    run(() => api.delete(`/ratings/${r.id}`), 'Could not delete that rating.');
  };

  const card = { background: t.card, borderRadius: 16, border: `1px solid ${t.border}`, boxShadow: t.shadow };
  const row = { display: 'flex', gap: 12, alignItems: 'center', padding: '12px 16px', borderTop: `1px solid ${t.border}` };
  const small = { background: 'none', border: `1px solid ${t.border}`, borderRadius: 999, padding: '5px 10px', fontSize: 12, color: t.textMuted, cursor: 'pointer', whiteSpace: 'nowrap' };
  const count = (list) => (Array.isArray(list) ? list.length : '…');

  const tabs = [
    { id: 'been', label: 'Been', n: count(been) },
    { id: 'saved', label: 'Saved', n: count(saved) },
    { id: 'rated', label: 'Rated', n: count(rated) },
    { id: 'badges', label: 'Badges', n: badges ? badges.earned.length : '…' },
  ];

  const list = { been, saved, rated }[tab];
  const error = errors[tab];

  return (
    <div style={{ maxWidth: 700, margin: '0 auto', padding: '0 0 40px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
        {onBack && (
          <button onClick={onBack} style={{ ...small, fontSize: 13, padding: '8px 16px' }}>← Back</button>
        )}
        <div>
          <div style={{ fontSize: 20, fontWeight: 800, color: t.text }}>Places</div>
          <div style={{ fontSize: 13, color: t.textMuted }}>
            {isMe ? 'Where you’ve been, where you’re going, and what you thought' : 'Where they’ve been and what they thought'}
          </div>
        </div>
        {isMe && (
          <button
            onClick={() => setShowAdd((s) => !s)}
            style={{
              marginLeft: 'auto', padding: '9px 16px', borderRadius: 999, border: 'none', cursor: 'pointer',
              background: showAdd ? t.accentSoft : t.accent, color: showAdd ? t.accent : '#fff', fontWeight: 700, fontSize: 13,
            }}
          >{showAdd ? 'Done' : '+ Add a place'}</button>
        )}
      </div>

      {isMe && showAdd && <AddPlace t={t} onChanged={load} />}

      <div role="tablist" style={{ display: 'flex', gap: 4, marginBottom: 12, background: t.card, borderRadius: 12, padding: 4, border: `1px solid ${t.border}` }}>
        {tabs.map((x) => (
          <button
            key={x.id}
            role="tab"
            aria-selected={tab === x.id}
            onClick={() => setTab(x.id)}
            style={{
              flex: 1, padding: '9px 6px', borderRadius: 9, border: 'none', cursor: 'pointer', fontSize: 13,
              background: tab === x.id ? t.accentSoft : 'none',
              color: tab === x.id ? t.accent : t.textMuted, fontWeight: tab === x.id ? 700 : 500,
            }}
          >{x.label} <span style={{ opacity: 0.7 }}>{x.n}</span></button>
        ))}
      </div>

      {error && (
        <div role="alert" style={{ ...card, padding: 14, marginBottom: 12, color: '#e5484d', fontSize: 13, display: 'flex', gap: 12, alignItems: 'center' }}>
          <span style={{ flex: 1 }}>{error}</span>
          <button style={small} onClick={load}>Retry</button>
        </div>
      )}

      {tab !== 'badges' && list === null && !error && (
        <div style={{ ...card, padding: 24, textAlign: 'center', color: t.textMuted }}>Loading…</div>
      )}

      {tab === 'been' && Array.isArray(been) && (
        <div style={{ ...card, overflow: 'hidden' }}>
          {been.length === 0 ? (
            <Empty t={t} icon="🧭" title={isMe ? 'Nowhere yet' : 'No places yet'}
              body={isMe ? 'Add a place you’ve been, or tick one off your saved list.' : 'They haven’t added any places.'} />
          ) : been.map((p, i) => (
            <div key={p.place_id} style={{ ...row, borderTop: i ? row.borderTop : 'none' }}>
              <PlaceThumb place={p} t={t} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, color: t.text, fontSize: 14 }}>{p.name}</div>
                <div style={{ fontSize: 12, color: t.textMuted }}>{where(p)}</div>
                <div style={{ fontSize: 11, color: t.textFaint || t.textMuted, marginTop: 2 }}>
                  {p.visit_count > 1 ? `${p.visit_count} visits · ` : ''}Last {fmtDate(p.last_visit)}
                </div>
              </div>
              {isMe && <button style={small} onClick={() => removeBeen(p)} aria-label={`Remove ${p.name}`}>Remove</button>}
            </div>
          ))}
        </div>
      )}

      {tab === 'saved' && Array.isArray(saved) && (
        <div style={{ ...card, overflow: 'hidden' }}>
          {saved.length === 0 ? (
            <Empty t={t} icon="📌" title="Nothing saved"
              body={isMe ? 'Save places you want to go, then tick them off when you do.' : 'They haven’t saved any places.'} />
          ) : saved.map((p, i) => (
            <div key={p.place_id} style={{ ...row, borderTop: i ? row.borderTop : 'none' }}>
              <PlaceThumb place={p} t={t} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, color: t.text, fontSize: 14 }}>{p.name}</div>
                <div style={{ fontSize: 12, color: t.textMuted }}>{where(p)}</div>
                <div style={{ fontSize: 11, color: t.textFaint || t.textMuted, marginTop: 2 }}>Saved {fmtDate(p.saved_at)}</div>
              </div>
              {isMe && (
                <div style={{ display: 'flex', gap: 6 }}>
                  <button style={{ ...small, color: t.accent, borderColor: t.accent }} onClick={() => markBeen(p)}>✓ Been</button>
                  <button style={small} onClick={() => unsave(p)} aria-label={`Unsave ${p.name}`}>Remove</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'rated' && Array.isArray(rated) && (
        <div style={{ ...card, overflow: 'hidden' }}>
          {rated.length === 0 ? (
            <Empty t={t} icon="★" title="No ratings yet"
              body={isMe ? 'Rate a place to remember what you thought of it.' : 'They haven’t rated any places.'} />
          ) : rated.map((r, i) => (
            <div key={r.id} style={{ ...row, alignItems: 'flex-start', borderTop: i ? row.borderTop : 'none' }}>
              <PlaceThumb place={{ ...r, name: r.place_name }} t={t} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, color: t.text, fontSize: 14 }}>{r.place_name}</div>
                <div style={{ fontSize: 12, color: t.textMuted, marginBottom: 4 }}>{where(r)}</div>
                <Stars value={r.rating} t={t} size={15} />
                {r.note && <div style={{ fontSize: 13, color: t.text, marginTop: 6, lineHeight: 1.45 }}>{r.note}</div>}
                <div style={{ fontSize: 11, color: t.textFaint || t.textMuted, marginTop: 4 }}>{fmtDate(r.created_at)}</div>
              </div>
              {isMe && <button style={small} onClick={() => unrate(r)} aria-label={`Delete rating for ${r.place_name}`}>Delete</button>}
            </div>
          ))}
        </div>
      )}

      {tab === 'badges' && (
        badges === null ? (!error && <div style={{ ...card, padding: 24, textAlign: 'center', color: t.textMuted }}>Loading…</div>) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>
            {badges.all.map((b) => (
              <div key={b.id} style={{ ...card, padding: 14, textAlign: 'center', opacity: b.earned ? 1 : 0.45 }}>
                <div style={{ fontSize: 28, filter: b.earned ? 'none' : 'grayscale(1)' }}>{b.icon}</div>
                <div style={{ fontWeight: 700, color: t.text, fontSize: 13, marginTop: 6 }}>{b.name}</div>
                <div style={{ fontSize: 11, color: t.textMuted, marginTop: 2 }}>{b.desc}</div>
                {!b.earned && <div style={{ fontSize: 10, color: t.textMuted, marginTop: 6, textTransform: 'uppercase', letterSpacing: 0.5 }}>Locked</div>}
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
}
