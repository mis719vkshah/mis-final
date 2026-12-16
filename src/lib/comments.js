import { MAX } from './apiGuards.js';

// Reads and validates { body } from a comment request.
export async function readCommentBody(request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body.body !== 'string') return { error: 'Comment must be text' };
  const text = body.body.trim();
  if (!text) return { error: 'Comment cannot be empty' };
  if (text.includes('\u0000')) return { error: 'Comment contains an invalid character' };
  if (text.length > MAX.comment) return { error: `Comment is too long: ${text.length} characters. Maximum is ${MAX.comment}.` };
  return { text };
}
