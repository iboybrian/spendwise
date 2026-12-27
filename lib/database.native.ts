import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite'

let db: SQLiteDatabase | null = null
let opening: Promise<SQLiteDatabase> | null = null

export async function initDatabase(): Promise<SQLiteDatabase> {
  if (db) return db
  // Startup calls this from more than one place at once; share the one open.
  if (opening) return opening
  opening = openAndMigrate().finally(() => { opening = null })
  return opening
}

async function openAndMigrate(): Promise<SQLiteDatabase> {
  const handle = await openDatabaseAsync('spendwise.db')

  await handle.execAsync(`
    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      amount REAL NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'Other',
      category_confidence REAL NOT NULL DEFAULT 0,
      date TEXT NOT NULL,
      recurring_expense_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS recurring_expenses (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      amount REAL NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'Other',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS incomes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      amount REAL NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'Other',
      date TEXT NOT NULL,
      is_recurring INTEGER NOT NULL DEFAULT 0,
      end_date TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS profile (
      id TEXT PRIMARY KEY,
      email TEXT,
      full_name TEXT,
      salary REAL,
      weekly_budget REAL,
      currency TEXT DEFAULT 'USD',
      language TEXT DEFAULT 'es',
      onboarding_completed INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS pending_changes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      table_name TEXT NOT NULL,
      operation TEXT NOT NULL,
      record_id TEXT,
      data TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `)

  db = handle
  return handle
}

// Opens on first use instead of throwing. Callers (screens, the sync queue, the
// startup profile load) can run before app/_layout.tsx's initDatabase() resolves,
// and a throw there turned into "no local data" rather than a visible error.
function getDatabase(): Promise<SQLiteDatabase> {
  return db ? Promise.resolve(db) : initDatabase()
}

// ─── Expenses ──────────────────────────────────────────

export async function getLocalExpenses(userId: string): Promise<any[]> {
  return (await getDatabase()).getAllAsync(
    'SELECT * FROM expenses WHERE user_id = ? ORDER BY date DESC, created_at DESC',
    [userId]
  )
}

export async function saveLocalExpense(expense: any): Promise<void> {
  await (await getDatabase()).runAsync(
    `INSERT OR REPLACE INTO expenses (id, user_id, amount, description, category, category_confidence, date, recurring_expense_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))`,
    [expense.id, expense.user_id, expense.amount, expense.description,
     expense.category, expense.category_confidence ?? 0, expense.date,
     expense.recurring_expense_id ?? null, expense.created_at ?? null]
  )
}

// One transaction for the whole batch: SQLite otherwise commits (and fsyncs)
// once per row, and this runs on every screen focus with every row the user has.
export async function saveLocalExpenses(expenses: any[]): Promise<void> {
  if (expenses.length === 0) return
  await (await getDatabase()).withTransactionAsync(async () => {
    for (const e of expenses) {
      await saveLocalExpense(e)
    }
  })
}

export async function updateLocalExpense(id: string, changes: any): Promise<void> {
  const sets: string[] = []
  const vals: any[] = []
  if (changes.amount !== undefined) { sets.push('amount = ?'); vals.push(changes.amount) }
  if (changes.description !== undefined) { sets.push('description = ?'); vals.push(changes.description) }
  if (changes.category !== undefined) { sets.push('category = ?'); vals.push(changes.category) }
  if (changes.date !== undefined) { sets.push('date = ?'); vals.push(changes.date) }
  if (sets.length === 0) return
  vals.push(id)
  await (await getDatabase()).runAsync(
    `UPDATE expenses SET ${sets.join(', ')} WHERE id = ?`,
    vals
  )
}

export async function deleteLocalExpense(id: string): Promise<void> {
  await (await getDatabase()).runAsync('DELETE FROM expenses WHERE id = ?', [id])
}

// ─── Recurring Expenses ────────────────────────────────

export async function getLocalRecurringExpenses(userId: string): Promise<any[]> {
  return (await getDatabase()).getAllAsync(
    'SELECT * FROM recurring_expenses WHERE user_id = ? AND is_active = 1 ORDER BY created_at DESC',
    [userId]
  )
}

export async function saveLocalRecurringExpense(rec: any): Promise<void> {
  await (await getDatabase()).runAsync(
    `INSERT OR REPLACE INTO recurring_expenses (id, user_id, amount, description, category, is_active, created_at)
     VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))`,
    [rec.id, rec.user_id, rec.amount, rec.description, rec.category,
     rec.is_active ?? 1, rec.created_at ?? null]
  )
}

export async function saveLocalRecurringExpenses(recs: any[]): Promise<void> {
  if (recs.length === 0) return
  await (await getDatabase()).withTransactionAsync(async () => {
    for (const r of recs) {
      await saveLocalRecurringExpense(r)
    }
  })
}

export async function deactivateLocalRecurringExpense(id: string): Promise<void> {
  await (await getDatabase()).runAsync(
    'UPDATE recurring_expenses SET is_active = 0 WHERE id = ?', [id]
  )
}

// ─── Incomes ───────────────────────────────────────────

export async function getLocalIncomes(userId: string): Promise<any[]> {
  return (await getDatabase()).getAllAsync(
    'SELECT * FROM incomes WHERE user_id = ? ORDER BY date DESC', [userId]
  )
}

export async function saveLocalIncomes(incomes: any[]): Promise<void> {
  if (incomes.length === 0) return
  const db = await getDatabase()
  await db.withTransactionAsync(async () => {
    for (const i of incomes) {
      await db.runAsync(
        `INSERT OR REPLACE INTO incomes (id, user_id, amount, description, category, date, is_recurring, end_date, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))`,
        [i.id, i.user_id, i.amount, i.description ?? '', i.category, i.date,
         i.is_recurring ? 1 : 0, i.end_date ?? null, i.created_at ?? null]
      )
    }
  })
}

export async function updateLocalIncome(id: string, changes: any): Promise<void> {
  const cols = ['amount', 'description', 'category', 'end_date'].filter(c => changes[c] !== undefined)
  if (cols.length === 0) return
  await (await getDatabase()).runAsync(
    `UPDATE incomes SET ${cols.map(c => `${c} = ?`).join(', ')} WHERE id = ?`,
    [...cols.map(c => changes[c]), id]
  )
}

export async function deleteLocalIncome(id: string): Promise<void> {
  await (await getDatabase()).runAsync('DELETE FROM incomes WHERE id = ?', [id])
}

// ─── Profile ───────────────────────────────────────────

export async function getLocalProfile(userId: string): Promise<any | null> {
  return (await getDatabase()).getFirstAsync('SELECT * FROM profile WHERE id = ?', [userId])
}

export async function saveLocalProfile(profile: any): Promise<void> {
  await (await getDatabase()).runAsync(
    `INSERT OR REPLACE INTO profile (id, email, full_name, salary, weekly_budget, currency, language, onboarding_completed)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [profile.id, profile.email ?? '', profile.full_name ?? '',
     profile.salary ?? null, profile.weekly_budget ?? null,
     profile.currency ?? 'USD', profile.language ?? 'es',
     profile.onboarding_completed ? 1 : 0]
  )
}

export async function updateLocalProfileField(id: string, field: string, value: any): Promise<void> {
  await (await getDatabase()).runAsync(
    `UPDATE profile SET ${field} = ? WHERE id = ?`, [value, id]
  )
}

// ─── Pending Changes (Sync Queue) ──────────────────────

export async function addPendingChange(
  tableName: string,
  operation: string,
  recordId: string | null,
  data: any
): Promise<void> {
  await (await getDatabase()).runAsync(
    'INSERT INTO pending_changes (table_name, operation, record_id, data) VALUES (?, ?, ?, ?)',
    [tableName, operation, recordId, JSON.stringify(data)]
  )
}

export async function getPendingChanges(): Promise<any[]> {
  return (await getDatabase()).getAllAsync(
    'SELECT * FROM pending_changes ORDER BY id ASC'
  )
}

export async function removePendingChange(id: number): Promise<void> {
  await (await getDatabase()).runAsync('DELETE FROM pending_changes WHERE id = ?', [id])
}

export async function clearPendingChanges(): Promise<void> {
  await (await getDatabase()).runAsync('DELETE FROM pending_changes')
}

/** Wipes everything cached on this device, the sync queue included. */
export async function clearLocalData(): Promise<void> {
  await (await getDatabase()).execAsync(
    'DELETE FROM expenses; DELETE FROM recurring_expenses; DELETE FROM incomes; DELETE FROM profile; DELETE FROM pending_changes;'
  )
}

export async function getPendingChangesCount(): Promise<number> {
  const row = await (await getDatabase()).getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) as count FROM pending_changes'
  )
  return row?.count ?? 0
}
