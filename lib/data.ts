import AsyncStorage from '@react-native-async-storage/async-storage'
import { supabase } from './supabase'
import { checkIsOnline } from './connectivity'
import {
  getLocalExpenses, saveLocalExpense, saveLocalExpenses,
  updateLocalExpense, deleteLocalExpense,
  getLocalRecurringExpenses, saveLocalRecurringExpense,
  saveLocalRecurringExpenses, deactivateLocalRecurringExpense,
  getLocalIncomes, saveLocalIncomes, updateLocalIncome, deleteLocalIncome,
  getLocalProfile, saveLocalProfile, updateLocalProfileField,
  addPendingChange, getPendingChanges, getPendingChangesCount, clearLocalData
} from './database'
import { syncPendingChanges } from './sync'
import { useStore } from '@/store/useStore'

// The id columns are UUIDs. React Native has no `crypto` global, so it needs the fallback.
function generateId(): string {
  return globalThis.crypto?.randomUUID?.() ?? 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = Math.floor(Math.random() * 16)
    return (ch === 'x' ? r : (r & 3) | 8).toString(16)
  })
}

async function bumpPending(): Promise<void> {
  useStore.getState().setPendingChangesCount(await getPendingChangesCount())
  if (await checkIsOnline()) syncPendingChanges().catch(e => console.warn('Sync error:', e))
}

// Rows with changes still queued. The server's copy of them is older than the
// local one (or missing), so a fetch must neither store it nor show it. Read
// this before the request: the queue can drain while it is in flight.
async function queuedIds(table: string): Promise<Set<string>> {
  return new Set((await getPendingChanges()).filter(c => c.table_name === table).map(c => c.record_id))
}

// A row with queued changes takes its next one through the queue too. Sent
// directly, it would miss an insert that hasn't gone out, or be overwritten
// when the older change is replayed.
async function canSend(table: string, id: string): Promise<boolean> {
  return (await checkIsOnline()) && !(await queuedIds(table)).has(id)
}

async function mergeQueued(
  rows: any[], queued: Set<string>,
  save: (rows: any[]) => Promise<void>, getLocal: () => Promise<any[]>
): Promise<any[]> {
  const fresh = rows.filter(r => !queued.has(r.id))
  await save(fresh)
  if (!queued.size) return fresh
  return [...(await getLocal()).filter(r => queued.has(r.id)), ...fresh]
}

// ─── Expenses ──────────────────────────────────────────

// Local copies only: instant, for painting a screen while the network call is
// still in flight. Always follow up with fetchExpenses / fetchRecurringExpenses.
export const getCachedExpenses = getLocalExpenses
export const getCachedRecurringExpenses = getLocalRecurringExpenses
export const getCachedIncomes = getLocalIncomes

// PostgREST returns at most this many rows per request, silently. Recurring
// costs add a row a day each, so one page stops covering the year fast, and a
// month with missing rows would show a balance better than the real one.
const PAGE_SIZE = 1000

export async function fetchExpenses(userId: string): Promise<any[]> {
  const online = await checkIsOnline()

  if (online) {
    try {
      // Keyed by id: a row inserted between two pages shifts the next one by one.
      const queued = await queuedIds('expenses')
      const byId = new Map<string, any>()
      for (let from = 0; ; from += PAGE_SIZE) {
        const { data, error } = await supabase
          .from('expenses')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .order('id')
          .range(from, from + PAGE_SIZE - 1)
        if (error) throw error
        for (const e of data) byId.set(e.id, e)
        if (data.length < PAGE_SIZE) break
      }
      return mergeQueued([...byId.values()], queued, saveLocalExpenses, () => getLocalExpenses(userId))
    } catch (e) {
      console.warn('Failed to fetch expenses from Supabase, using local', e)
    }
  }

  return getLocalExpenses(userId)
}

export async function insertExpense(expense: any): Promise<any> {
  const id = expense.id || generateId()
  const newExpense = { ...expense, id }

  const online = await checkIsOnline()
  if (online) {
    const { data, error } = await supabase.from('expenses').insert(newExpense).select().single()
    if (!error && data) {
      await saveLocalExpense(data)
      return data
    }
  }

  newExpense.created_at ??= new Date().toISOString() // when it was made, not when it syncs
  await saveLocalExpense(newExpense)
  await addPendingChange('expenses', 'INSERT', id, newExpense)
  await bumpPending()
  return newExpense
}

export async function updateExpense(id: string, changes: any): Promise<void> {
  const online = await canSend('expenses', id)
  if (online) {
    const { error } = await supabase.from('expenses').update(changes).eq('id', id)
    if (!error) {
      await updateLocalExpense(id, changes)
      return
    }
  }

  await updateLocalExpense(id, changes)
  await addPendingChange('expenses', 'UPDATE', id, { changes })
  await bumpPending()
}

export async function deleteExpense(id: string): Promise<void> {
  const online = await canSend('expenses', id)
  if (online) {
    const { error } = await supabase.from('expenses').delete().eq('id', id)
    if (!error) {
      await deleteLocalExpense(id)
      return
    }
  }

  await deleteLocalExpense(id)
  await addPendingChange('expenses', 'DELETE', id, {})
  await bumpPending()
}

// ─── Recurring Expenses ────────────────────────────────

export async function fetchRecurringExpenses(userId: string): Promise<any[]> {
  const online = await checkIsOnline()

  if (online) {
    try {
      const queued = await queuedIds('recurring_expenses')
      const { data, error } = await supabase
        .from('recurring_expenses')
        .select('*')
        .eq('user_id', userId)
        .eq('is_active', true)
        .order('created_at', { ascending: false })

      if (!error && data) {
        return mergeQueued(data, queued, saveLocalRecurringExpenses, () => getLocalRecurringExpenses(userId))
      }
    } catch (e) {
      console.warn('Failed to fetch recurring from Supabase, using local', e)
    }
  }

  return getLocalRecurringExpenses(userId)
}

export async function insertRecurringExpense(rec: any): Promise<any> {
  const id = rec.id || generateId()
  const newRec = { ...rec, id, is_active: true }

  const online = await checkIsOnline()
  if (online) {
    const { data, error } = await supabase.from('recurring_expenses').insert(newRec).select().single()
    if (!error && data) {
      await saveLocalRecurringExpense(data)
      return data
    }
  }

  newRec.created_at ??= new Date().toISOString()
  await saveLocalRecurringExpense(newRec)
  await addPendingChange('recurring_expenses', 'INSERT', id, newRec)
  await bumpPending()
  return newRec
}

export async function deactivateRecurringExpense(id: string): Promise<void> {
  const online = await canSend('recurring_expenses', id)
  if (online) {
    const { error } = await supabase.from('recurring_expenses').update({ is_active: false }).eq('id', id)
    if (!error) {
      await deactivateLocalRecurringExpense(id)
      return
    }
  }

  await deactivateLocalRecurringExpense(id)
  await addPendingChange('recurring_expenses', 'UPDATE', id, { is_active: false })
  await bumpPending()
}

// ─── Incomes ───────────────────────────────────────────

export async function fetchIncomes(userId: string): Promise<any[]> {
  if (await checkIsOnline()) {
    try {
      const queued = await queuedIds('incomes')
      const { data, error } = await supabase
        .from('incomes')
        .select('*')
        .eq('user_id', userId)
        .order('date', { ascending: false })
      if (error) throw error
      return mergeQueued(data, queued, saveLocalIncomes, () => getLocalIncomes(userId))
    } catch (e) {
      console.warn('Failed to fetch incomes from Supabase, using local', e)
    }
  }

  return getLocalIncomes(userId)
}

export async function insertIncome(income: any): Promise<void> {
  const newIncome = { ...income, id: income.id || generateId() }

  if (await checkIsOnline()) {
    const { data, error } = await supabase.from('incomes').insert(newIncome).select().single()
    if (!error && data) {
      await saveLocalIncomes([data])
      return
    }
  }

  await saveLocalIncomes([newIncome])
  await addPendingChange('incomes', 'INSERT', newIncome.id, newIncome)
  await bumpPending()
}

export async function updateIncome(id: string, changes: any): Promise<void> {
  if (await canSend('incomes', id)) {
    const { error } = await supabase.from('incomes').update(changes).eq('id', id)
    if (!error) {
      await updateLocalIncome(id, changes)
      return
    }
  }

  await updateLocalIncome(id, changes)
  await addPendingChange('incomes', 'UPDATE', id, changes)
  await bumpPending()
}

export async function deleteIncome(id: string): Promise<void> {
  if (await canSend('incomes', id)) {
    const { error } = await supabase.from('incomes').delete().eq('id', id)
    if (!error) {
      await deleteLocalIncome(id)
      return
    }
  }

  await deleteLocalIncome(id)
  await addPendingChange('incomes', 'DELETE', id, {})
  await bumpPending()
}

// ─── Profile ───────────────────────────────────────────

export async function fetchProfile(userId: string): Promise<any | null> {
  const online = await checkIsOnline()

  // A queued profile edit means the server row is behind the local one. Reading
  // the server back here would resurrect the old values — most visibly
  // onboarding_completed: false, which bounces an onboarded user into the
  // budget wizard again. Trust local until the queue drains.
  if ((await getPendingChanges()).some(c => c.table_name === 'profile')) {
    const local = await getLocalProfile(userId)
    if (local) return local
  }

  if (online) {
    try {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('id', userId)
        .single()

      if (!error && data) {
        await saveLocalProfile(data)
        return data
      }
    } catch (e) {
      console.warn('Failed to fetch profile from Supabase, using local', e)
    }
  }

  return getLocalProfile(userId)
}

export async function updateProfileField(id: string, field: string, value: any): Promise<void> {
  const online = await canSend('profile', id)

  if (online) {
    const { error } = await supabase.from('users').update({ [field]: value }).eq('id', id)
    if (!error) {
      await updateLocalProfileField(id, field, value)
      return
    }
  }

  await updateLocalProfileField(id, field, value)
  await addPendingChange('profile', 'UPDATE', id, { [field]: value })
  await bumpPending()
}

export async function updateProfile(profile: any): Promise<void> {
  const online = await canSend('profile', profile.id)

  if (online) {
    const { error } = await supabase.from('users').update(profile).eq('id', profile.id)
    if (!error) {
      await saveLocalProfile(profile)
      return
    }
  }

  await saveLocalProfile(profile)
  await addPendingChange('profile', 'UPDATE', profile.id, profile)
  await bumpPending()
}

/** Online only: deletes the account on the server, then every trace of it on this device. */
export async function deleteAccount(userId: string): Promise<void> {
  const { error } = await supabase.functions.invoke('delete-account')
  if (error) throw error

  try {
    await clearLocalData()
    // Custom categories are kept outside the local database.
    await AsyncStorage.multiRemove([`@custom_cats_${userId}`, `@custom_cat_colors_${userId}`])
    useStore.getState().setPendingChangesCount(0)
  } finally {
    // 'local': the server-side session is already gone with the user.
    await supabase.auth.signOut({ scope: 'local' })
  }
}
