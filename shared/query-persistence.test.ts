import assert from 'node:assert/strict'
import { test } from 'node:test'

import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister'
import { QueryClient } from '@tanstack/react-query'
import {
  persistQueryClientRestore,
  persistQueryClientSave,
} from '@tanstack/react-query-persist-client'

test('a new QueryClient restores saved data and respects cache removal', async () => {
  const cache = new Map<string, string>()
  const persister = createAsyncStoragePersister({
    storage: {
      getItem: (key) => cache.get(key) ?? null,
      setItem: (key, value) => {
        cache.set(key, value)
      },
      removeItem: (key) => {
        cache.delete(key)
      },
    },
    throttleTime: 0,
  })
  const key = ['accounts']
  const accounts = [{ id: 'test', balance: 123 }]
  const original = new QueryClient()
  original.setQueryData(key, accounts)
  await persistQueryClientSave({ queryClient: original, persister })

  const restored = new QueryClient()
  await persistQueryClientRestore({ queryClient: restored, persister })
  assert.deepEqual(restored.getQueryData(key), accounts)

  await persister.removeClient()
  const signedOut = new QueryClient()
  await persistQueryClientRestore({ queryClient: signedOut, persister })
  assert.equal(signedOut.getQueryData(key), undefined)
})
