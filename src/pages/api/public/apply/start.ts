import type { APIRoute } from 'astro';
import { assertSameOrigin, jsonResponse } from '../../../../lib/http';

export const POST: APIRoute = ({ request, locals }) => {
  assertSameOrigin(request, locals.env);
  return jsonResponse({ error: 'Email verification is no longer required. Refresh the application page.' }, 410);
};

export const GET: APIRoute = () => jsonResponse({ error: 'Method not allowed' }, 405);
