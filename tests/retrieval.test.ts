import { it, expect } from 'vitest';
import { reciprocalRankFusion, validateCitationSelection } from '../src/domain/retrieval';
it('combines semantic-only and lexical-only matches with shared matches ranked first', () =>
  expect(
    reciprocalRankFusion([
      ['lexical', 'shared'],
      ['semantic', 'shared'],
    ])[0],
  ).toBe('shared'));
it('rejects invented citation IDs instead of rendering them', () =>
  expect(() => validateCitationSelection(['invented'], new Set(['real']))).toThrow(
    'UNSUPPORTED_CITATION',
  ));
it('does not give duplicate matches extra weight', () =>
  expect(reciprocalRankFusion([['a', 'a', 'b']])).toEqual(['a', 'b']));
