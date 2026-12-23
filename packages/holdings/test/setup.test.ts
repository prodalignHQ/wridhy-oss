import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assertValidSetup, checkChoices, listHoldingsProviders, setupFields, visibleSettings, withDefaults } from '../src/index.js'
import type { SetupStep } from '../src/index.js'

const provider = (setup: SetupStep[]) => ({ id: 't', setup })

test('every registered source declares a valid setup', () => {
  for (const p of listHoldingsProviders()) {
    assert.doesNotThrow(() => assertValidSetup(p), p.id)
    assert.ok(setupFields(p).length > 0, `${p.id} asks for nothing`)
  }
})

test('a malformed setup fails when the source is loaded', () => {
  const f = (fields: Extract<SetupStep, { kind: 'fields' }>['fields']): SetupStep[] => [{ kind: 'fields', title: 't', fields }]
  assert.throws(() => assertValidSetup(provider(f([{ key: 'a', label: 'A' }, { key: 'a', label: 'A2' }]))), /twice/)
  assert.throws(() => assertValidSetup(provider(f([{ key: 'accessToken', label: 'x' }]))), /reserved/)
  assert.throws(() => assertValidSetup(provider(f([{ key: 'a', label: 'A', type: 'select' }]))), /options/)
  assert.throws(() => assertValidSetup(provider(f([{ key: 'a', label: 'A', type: 'toggle', secret: true }]))), /secret/)
  assert.throws(
    () => assertValidSetup(provider(f([{ key: 'a', label: 'A', type: 'select', options: [{ value: '1', label: 'one' }], default: '2' }]))),
    /default/
  )
})

const fields = [
  { key: 'secretKey', label: 'Key', secret: true },
  { key: 'region', label: 'Region', type: 'select', options: [{ value: 'in', label: 'India' }, { value: 'us', label: 'US' }], default: 'in' },
  { key: 'notify', label: 'Notify', type: 'toggle', default: 'false' },
] as const

test('defaults fill what was left out, and choices are checked', () => {
  assert.deepEqual(withDefaults(fields, { secretKey: 'k' }), { secretKey: 'k', region: 'in', notify: 'false' })
  assert.equal(checkChoices(fields, { region: 'in', notify: 'true' }), null)
  assert.match(checkChoices(fields, { region: 'mars' }) ?? '', /Region/)
  assert.match(checkChoices(fields, { notify: 'maybe' }) ?? '', /Notify/)
})

test('only non-secret fields are shown back, never a secret or a session key', () => {
  const shown = visibleSettings(provider([{ kind: 'fields', title: 't', fields: [...fields] }]), {
    secretKey: 'hunter2',
    region: 'us',
    notify: 'true',
    accessToken: 'tok',
    consentedAt: 'now',
  })
  assert.deepEqual(shown, { region: 'us', notify: 'true' })
})
