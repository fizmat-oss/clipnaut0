import test from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { parseJsonReply } from './openaiCompat.js';

const schema = z.object({ tags: z.array(z.string()) });

test('parses JSON wrapped in fences, prose, and think blocks', () => {
  const reply = '<think>maybe {"tags": 1}</think>Sure!\n```json\n{"tags": ["a", "b"]}\n```';
  assert.deepEqual(parseJsonReply(reply, schema), { tags: ['a', 'b'] });
});

test('rejects replies that are not JSON or do not match the schema', () => {
  assert.throws(() => parseJsonReply('no json here', schema), /wrong format/);
  assert.throws(() => parseJsonReply('{"tags": "a"}', schema), /wrong format/);
});
