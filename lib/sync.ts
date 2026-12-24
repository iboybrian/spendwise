import { supabase } from './supabase'
import {
  getPendingChanges, removePendingChange,
  getPendingChangesCount
} from './database'
import { useStore } from '@/store/useStore'

// An earlier attempt arrived but its answer was lost. Ids come from the device,
// so the row already there is this one.
const alreadySaved = (error: { code?: string }) => error.code === '23505'

export async function syncPendingChanges(): Promise<{ synced: number; failed: number }> {
  const store = useStore.getState()
  if (store.syncInProgress) return { synced: 0, failed: 0 }

  if (!(await getPendingChangesCount())) return { synced: 0, failed: 0 }
  // Signed out, Supabase accepts an update or delete, touches no rows and
  // reports no error: the change would leave the queue without being saved.
  const { data } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }))
  if (!data.session || useStore.getState().syncInProgress) return { synced: 0, failed: 0 }

  store.setSyncInProgress(true)
  let synced = 0
  let failed = 0
  // Changes to one row only make sense in order: if its insert didn't go
  // through, its update has nothing to change yet.
  const blocked = new Set<string>()

  try {
    const changes = await getPendingChanges()

    for (const change of changes) {
      const data = JSON.parse(change.data)
      let success = false
      if (blocked.has(change.record_id)) {
        failed++
        continue
      }

      try {
        switch (change.table_name) {
          case 'expenses': {
            if (change.operation === 'INSERT') {
              const { error } = await supabase.from('expenses').insert(data)
              if (!error || alreadySaved(error)) success = true
            } else if (change.operation === 'UPDATE') {
              const { error } = await supabase.from('expenses').update(data.changes).eq('id', change.record_id)
              if (!error) success = true
            } else if (change.operation === 'DELETE') {
              const { error } = await supabase.from('expenses').delete().eq('id', change.record_id)
              if (!error) success = true
            }
            break
          }
          case 'recurring_expenses': {
            if (change.operation === 'INSERT') {
              const { error } = await supabase.from('recurring_expenses').insert(data)
              if (!error || alreadySaved(error)) success = true
            } else if (change.operation === 'UPDATE') {
              const { error } = await supabase.from('recurring_expenses').update(data).eq('id', change.record_id)
              if (!error) success = true
            } else if (change.operation === 'DELETE') {
              const { error } = await supabase.from('recurring_expenses').delete().eq('id', change.record_id)
              if (!error) success = true
            }
            break
          }
          case 'incomes': {
            if (change.operation === 'INSERT') {
              const { error } = await supabase.from('incomes').insert(data)
              if (!error || alreadySaved(error)) success = true
            } else if (change.operation === 'UPDATE') {
              const { error } = await supabase.from('incomes').update(data).eq('id', change.record_id)
              if (!error) success = true
            } else if (change.operation === 'DELETE') {
              const { error } = await supabase.from('incomes').delete().eq('id', change.record_id)
              if (!error) success = true
            }
            break
          }
          case 'profile': {
            if (change.operation === 'UPDATE') {
              const { error } = await supabase.from('users').update(data).eq('id', change.record_id)
              if (!error) success = true
            }
            break
          }
        }
      } catch (e) {
        console.warn('Sync failed for change', change.id, e)
      }

      if (success) {
        await removePendingChange(change.id)
        synced++
      } else {
        blocked.add(change.record_id)
        failed++
      }
    }
  } finally {
    store.setSyncInProgress(false)
    const count = await getPendingChangesCount()
    store.setPendingChangesCount(count)
    // Something was queued while this pass ran.
    if (count && synced && !failed) syncPendingChanges().catch(e => console.warn('Sync error:', e))
  }

  return { synced, failed }
}
