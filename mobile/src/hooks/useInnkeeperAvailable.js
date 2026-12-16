// src/hooks/useInnkeeperAvailable.js
// Whether the Innkeeper can answer at all.
//
// The server only has the feature when an AI key is configured
// (GET /api/sommelier/status). Without one, every message got a setup notice,
// so the entry points hide instead: members, and app reviewers, never meet a
// feature that cannot answer. Errors count as "not available".
//
// One request per app session, shared by every caller.

import { useEffect, useState } from 'react';
import api from '../api';

let cached = null;   // true | false once known
let inflight = null; // shared promise while the first call is running

export function fetchInnkeeperAvailable() {
  if (cached !== null) return Promise.resolve(cached);
  if (!inflight) {
    inflight = api.get('/sommelier/status')
      .then((r) => { cached = !!r?.data?.available; return cached; })
      .catch(() => false) // not cached: a network blip may be retried later
      .finally(() => { inflight = null; });
  }
  return inflight;
}

/** @returns {boolean|null} null while unknown, then true/false. */
export default function useInnkeeperAvailable() {
  const [available, setAvailable] = useState(cached);
  useEffect(() => {
    let alive = true;
    fetchInnkeeperAvailable().then((v) => { if (alive) setAvailable(v); });
    return () => { alive = false; };
  }, []);
  return available;
}
