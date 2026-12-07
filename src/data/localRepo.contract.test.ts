import { describeRepoContract } from '../test/repoContract'
import { createLocalRepo, LOCAL_STORAGE_KEY } from './localRepo'

describeRepoContract('local', () => {
  localStorage.removeItem(LOCAL_STORAGE_KEY)
  return createLocalRepo('contract-user', 'UTC')
})
