// Short share links: stores an already-packed share string (see src/utils/shareLink.js) and hands back a short id.
// POST /api/share  body: packed string  -> { id }
// GET  /api/share?id=...                -> packed string
import { getStore } from '@netlify/blobs';

const MAX_BYTES = 1024 * 1024; // matches what a person reasonably shares; keeps the store from being a free file host
const PACKED = /^[A-Za-z0-9_-]+$/;
const ID = /^[A-Za-z0-9_-]{10}$/;

// Same data always gets the same id, so re-sharing doesn't pile up copies.
const idFor = async (text) => {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return Buffer.from(hash).toString('base64url').slice(0, 10);
};

export default async (req) => {
  const store = getStore('shares');

  if (req.method === 'POST') {
    const body = await req.text();
    if (!body || body.length > MAX_BYTES || !PACKED.test(body)) return new Response('Bad share data', { status: 400 });
    const id = await idFor(body);
    await store.set(id, body);
    return Response.json({ id });
  }

  if (req.method === 'GET') {
    const id = new URL(req.url).searchParams.get('id') || '';
    if (!ID.test(id)) return new Response('Bad id', { status: 400 });
    const data = await store.get(id);
    if (data === null) return new Response('Not found', { status: 404 });
    return new Response(data, { headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'public, max-age=31536000, immutable' } });
  }

  return new Response('Method not allowed', { status: 405 });
};

export const config = { path: '/api/share' };
