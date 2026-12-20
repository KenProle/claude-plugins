// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { compareExposed } from './support/exposed-objects.ts'

describe('exposed-object comparison', () => {
  const covered = ['rest:purchases', 'rest:cards', 'rpc:applied_migrations']

  it('SEC-4.4 passes when the exposed objects and the covered list match', () => {
    expect(compareExposed(['rpc:applied_migrations', 'rest:cards', 'rest:purchases'], covered)).toEqual({ missing: [], stale: [] })
  })

  it('SEC-4.4 names an exposed table or function that has no entry in the list', () => {
    const r = compareExposed([...covered, 'rest:tags', 'rpc:export_everything'], covered)
    expect(r.missing).toEqual(['rest:tags', 'rpc:export_everything'])
    expect(r.stale).toEqual([])
  })

  it('SEC-4.4 names a listed object that no longer exists', () => {
    const r = compareExposed(['rest:purchases', 'rpc:applied_migrations'], covered)
    expect(r.missing).toEqual([])
    expect(r.stale).toEqual(['rest:cards'])
  })

  it('SEC-4.4 reports both problems together', () => {
    const r = compareExposed(['rest:purchases', 'rest:budget_alerts'], ['rest:purchases', 'rest:cards'])
    expect(r).toEqual({ missing: ['rest:budget_alerts'], stale: ['rest:cards'] })
  })
})
