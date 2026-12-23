/**
 * A marker that changes each time an offline queue is cleared (sign-out).
 * Work that started before a clear compares it with its start and then
 * writes nothing into the cleared queue. It is kept in storage under `key`,
 * so other tabs see the clear, and counted in this tab too, for a storage
 * that refuses the write.
 */
export function createGeneration(
  getStorage: () => Pick<Storage, 'getItem' | 'setItem'> | null,
  key: string
) {
  let count = 0;
  const stored = (): string => {
    try {
      return getStorage()?.getItem(key) ?? '';
    } catch {
      return '';
    }
  };
  return {
    current: (): string => `${count}:${stored()}`,
    bump() {
      count += 1;
      try {
        getStorage()?.setItem(
          key,
          `${Date.now()}-${Math.random().toString(36).slice(2)}`
        );
      } catch {
        // Refused: this tab's own count still changes.
      }
    },
  };
}
