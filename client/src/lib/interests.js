// Broad life interests, mirrored from the mobile catalog
// (mobile/src/screens/onboarding-v2/interests.js). Keys are what the server
// stores: POST /api/onboarding/interests saves them comma-joined in
// users.interests, and GET /api/users/me returns that string.
export const INTERESTS = [
  { key: 'travel', label: 'Travel', emoji: '✈️' },
  { key: 'food', label: 'Food', emoji: '🍽️' },
  { key: 'music', label: 'Music', emoji: '🎶' },
  { key: 'nightlife', label: 'Nightlife', emoji: '🌙' },
  { key: 'events', label: 'Events', emoji: '📅' },
  { key: 'photography', label: 'Photography', emoji: '📷' },
  { key: 'experiences', label: 'Experiences', emoji: '✨' },
  { key: 'sports', label: 'Sports', emoji: '⚽' },
  { key: 'art', label: 'Art', emoji: '🎨' },
  { key: 'fashion', label: 'Fashion', emoji: '👗' },
  { key: 'social', label: 'Social', emoji: '👥' },
  { key: 'places', label: 'Places', emoji: '📍' },
];

export const MIN_INTERESTS = 3;

const BY_KEY = Object.fromEntries(INTERESTS.map((i) => [i.key, i]));

// users.interests is a comma-joined string; keep only keys we know.
export function parseInterests(raw) {
  if (Array.isArray(raw)) return raw.filter((k) => BY_KEY[k]);
  return String(raw || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((k) => BY_KEY[k]);
}

export function interestMeta(key) {
  return BY_KEY[key] || null;
}

// The moment emoji a post, story or group carries (the `drink` field on the
// wire). Same set as the mobile DrinkPicker.
export const MOMENTS = [
  { emoji: '✨', label: 'A moment' },
  { emoji: '🌇', label: 'The view' },
  { emoji: '🍽️', label: 'The table' },
  { emoji: '🎶', label: 'The music' },
  { emoji: '👥', label: 'The people' },
  { emoji: '🧭', label: 'Exploring' },
  { emoji: '☕', label: 'Slow one' },
  { emoji: '🌙', label: 'Late night' },
  { emoji: '🎉', label: 'Celebrating' },
  { emoji: '🏖️', label: 'Away' },
];

export const DEFAULT_MOMENT = '✨';
