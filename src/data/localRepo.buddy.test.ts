import { beforeEach, describe, expect, it } from 'vitest'
import { UserError } from '../domain/actions'
import { createLocalRepo, LOCAL_STORAGE_KEY } from './localRepo'

describe('localRepo: accountability buddy', () => {
  beforeEach(() => localStorage.removeItem(LOCAL_STORAGE_KEY))

  it('stays unpaired and explains that pairing needs sign-in', async () => {
    const repo = createLocalRepo('u1', 'UTC')
    expect(await repo.getMyBuddy('2026-12-09')).toBeNull()
    await expect(repo.createBuddyInvite()).rejects.toBeInstanceOf(UserError)
    await expect(repo.acceptBuddyInvite('ABCD1234')).rejects.toBeInstanceOf(UserError)
    await expect(repo.sendBuddyCheer('2026-12-09')).rejects.toBeInstanceOf(UserError)
    await expect(repo.unpairBuddy()).rejects.toBeInstanceOf(UserError)
  })
})
