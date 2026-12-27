import AsyncStorage from '@react-native-async-storage/async-storage'
import { supabase } from './supabase'
import { checkIsOnline } from './connectivity'
import {
  getLocalExpenses, saveLocalExpense, saveLocalExpenses,
  updateLocalExpense, deleteLocalExpense,
  getLocalRecurringExpenses, saveLocalRecurringExpense,
  saveLocalRecurringExpenses, deactivateLocalRecurringExpense,
  getLocalProfile, saveLocalProfile, updateLocalProfileField,
  addPendingChange, getPendingChanges, getPendingChangesCount, clearLocalData
} from './database'
import { useStore } from '@/store/useStore'

function generateId(): string {
  return crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`
}

async function bumpPending(): Promise<void> {
  useStore.getState().setPendingChangesCount(await getPendingChangesCount())
}

// ─── Expenses ──────────────────────────────────────────

// Local copies only: instant, for painting a screen while the network call is
// still in flight. Always follow up with fetchExpenses / fetchRecurringExpenses.
export const getCachedExpenses = getLocalExpenses
export const getCachedRecurringExpenses = getLocalRecurringExpenses

export async function fetchExpenses(userId: string): Promise<any[]> {
  const online = await checkIsOnline()

  if (online) {
    try {
      const { data, error } = await supabase
        .from('expenses')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })

      if (!error && data) {
        await saveLocalExpenses(data)
        return data
      }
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

  await saveLocalExpense(newExpense)
  await addPendingChange('expenses', 'INSERT', id, newExpense)
  await bumpPending()
  return newExpense
}

export async function updateExpense(id: string, changes: any): Promise<void> {
  const online = await checkIsOnline()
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
  const online = await checkIsOnline()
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
      const { data, error } = await supabase
        .from('recurring_expenses')
        .select('*')
        .eq('user_id', userId)
        .eq('is_active', true)
        .order('created_at', { ascending: false })

      if (!error && data) {
        await saveLocalRecurringExpenses(data)
        return data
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

  await saveLocalRecurringExpense(newRec)
  await addPendingChange('recurring_expenses', 'INSERT', id, newRec)
  await bumpPending()
  return newRec
}

export async function deactivateRecurringExpense(id: string): Promise<void> {
  const online = await checkIsOnline()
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

// ─── Profile ───────────────────────────────────────────

export async function fetchProfile(userId: string): Promise<any | null> {
  const online = await checkIsOnline()

  // A queued profile edit means the server row is behind the local one. Reading
  // the server back here would resurrect the old values — most visibly
  // onboarding_completed: false, which bounces an onboarded user into the
  // budget wizard again. Trust local until the queue drains.
  if ((await getPendingChanges()).some(c => c.table_name === 'profile')) {
    const local = await getLocalProfile()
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

  return getLocalProfile()
}

export async function updateProfileField(id: string, field: string, value: any): Promise<void> {
  const online = await checkIsOnline()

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
  const online = await checkIsOnline()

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
