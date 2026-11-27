import { OAuth2Client } from 'google-auth-library';

let client;

export const googleReady = () => Boolean(process.env.GOOGLE_CLIENT_ID);

export async function verifyGoogleCredential(credential) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) throw Object.assign(new Error('Google sign-in is not configured.'), { status: 503 });
  if (!credential) throw Object.assign(new Error('Google sign-in was cancelled.'), { status: 400 });
  client = client || new OAuth2Client(clientId);
  const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
  const payload = ticket.getPayload() || {};
  if (!payload.email || payload.email_verified === false) {
    throw Object.assign(new Error('Google did not provide a verified email address.'), { status: 401 });
  }
  return {
    googleId: payload.sub,
    email: String(payload.email).toLowerCase(),
    name: payload.name || String(payload.email).split('@')[0],
    picture: payload.picture || '',
  };
}
