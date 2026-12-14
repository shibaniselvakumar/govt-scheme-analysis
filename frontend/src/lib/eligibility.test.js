import test from 'node:test'
import assert from 'node:assert/strict'
import { eligibilityStatus } from './eligibility.js'

test('explicit eligibility diagnostic is authoritative', () => {
  assert.equal(eligibilityStatus({ component_scores: { eligibility: { status: 'unknown' } } }), 'unknown')
})

test('UNKNOWN rule result remains unknown and never becomes eligible', () => {
  assert.equal(eligibilityStatus({ per_rule_results: [{ field: 'age', status: 'UNKNOWN' }] }), 'unknown')
  assert.equal(eligibilityStatus({ eligibility_matrix: { age: { status: 'UNKNOWN' } } }), 'unknown')
})

test('membership in eligible results is distinct from rejected-rule failure', () => {
  assert.equal(eligibilityStatus({ scheme_id: 'S1' }, [{ scheme_id: 'S1' }]), 'eligible')
  assert.equal(eligibilityStatus({ per_rule_results: [{ field: 'age', status: 'FAIL' }] }), 'ineligible')
})
