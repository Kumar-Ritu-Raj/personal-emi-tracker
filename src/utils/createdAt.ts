export interface CreatedTimestampEntry {
  date: string
  createdAt?: string
  transactionId?: string
}

export function compareNewestCreatedFirst(
  a: CreatedTimestampEntry,
  b: CreatedTimestampEntry,
): number {
  const aCreated = a.createdAt ? Date.parse(a.createdAt) : Number.NaN
  const bCreated = b.createdAt ? Date.parse(b.createdAt) : Number.NaN

  if (Number.isFinite(aCreated) && Number.isFinite(bCreated) && aCreated !== bCreated) {
    return bCreated - aCreated
  }
  if (Number.isFinite(aCreated) && !Number.isFinite(bCreated)) return -1
  if (!Number.isFinite(aCreated) && Number.isFinite(bCreated)) return 1

  const dateOrder = b.date.localeCompare(a.date)
  if (dateOrder !== 0) return dateOrder
  return (b.transactionId ?? '').localeCompare(a.transactionId ?? '')
}
