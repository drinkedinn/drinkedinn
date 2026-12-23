// src/hooks/useAgeVerificationAvailable.js
// Whether an age check can actually be run.
//
// The server only offers it when a verification provider is set up
// (GET /api/age/status reports `available`). Without one, the screen showed a
// red "isn't available" notice over two greyed-out buttons, so the entry point
// hides instead: members, and app reviewers, never meet a check they cannot do.
// Errors count as "not available".
//
// Same shape as useInnkeeperAvailable: one request per app session, shared by
// every caller.

import { useEffect, useState } from 'react';
import api from '../api';

let cached = null;   // true | false once known
let inflight = null; // shared promise while the first call is running

export function fetchAgeVerificationAvailable() {
  if (cached !== null) return Promise.resolve(cached);
  if (!inflight) {
    inflight = api.get('/age/status')
      .then((r) => { cached = r?.data?.available === true; return cached; })
      .catch(() => false) // not cached: a network blip may be retried later
      .finally(() => { inflight = null; });
  }
  return inflight;
}

/** @returns {boolean|null} null while unknown, then true/false. */
export default function useAgeVerificationAvailable() {
  const [available, setAvailable] = useState(cached);
  useEffect(() => {
    let alive = true;
    fetchAgeVerificationAvailable().then((v) => { if (alive) setAvailable(v); });
    return () => { alive = false; };
  }, []);
  return available;
}
