/**
 * Signed-out sessions. A token that has been signed out is refused until it would have expired.
 * The list is kept in memory (one server) and saved so it survives a restart.
 */
import { store } from '../store.js';

let loading;
const list = () => {
  loading = loading || store.all('revokedSessions')
    .then((rows) => new Set(rows.map((row) => row.jti)))
    .catch((error) => { loading = undefined; throw error; });
  return loading;
};

export const isRevoked = async (jti) => Boolean(jti) && (await list()).has(jti);

export async function revoke(jti) {
  if (!jti || (await list()).has(jti)) return;
  (await list()).add(jti);
  await store.insert('revokedSessions', { jti }).catch((error) => { if (error.status !== 409) throw error; });
}
