import type { GameSave } from './types';

type Entry = { id: string; patch: Partial<GameSave>; attemptedRevision?: number };
export type CloudJournal = { revision: number; base: GameSave; entries: Entry[] };
export const cacheOwnerKey = 'drivex-local-owner';
const key = (userId: string) => `drivex-journal:${userId}`;
const operationId = () => crypto.randomUUID();

export function readJournal(userId: string): CloudJournal | null {
  const raw = localStorage.getItem(key(userId));
  if (!raw) return null;
  const value = JSON.parse(raw) as CloudJournal;
  if (!Number.isInteger(value.revision) || !value.base || !Array.isArray(value.entries)) {
    throw new Error('Cihazdaki eşitleme kuyruğu okunamadı. Yerel kaydını silmeden bulut kaydını yeniden yükle.');
  }
  return value;
}

export function storeJournal(userId: string, journal: CloudJournal) {
  localStorage.setItem(key(userId), JSON.stringify(journal));
}

export function latestJournalSave(journal: CloudJournal): GameSave {
  return journal.entries.reduce((save, entry) => ({ ...save, ...entry.patch }), journal.base);
}

function economicSignature(save: GameSave) {
  return JSON.stringify({
    money: save.money, day: save.day, listings: save.listings,
    galleryLevel: save.galleryLevel, employees: save.employees,
    partsInventory: save.partsInventory, history: save.history,
    marketCars: save.marketCars,
    ownedCars: save.ownedCars.map(({ km, fuel, condition, engine, partHealth, cleanliness, ...car }) => car),
  });
}

/** Queue commits in order, but combine driving-only changes to keep offline storage bounded. */
export function enqueueSnapshot(journal: CloudJournal, save: GameSave, sendingId?: string) {
  const previous = latestJournalSave(journal);
  const patch = Object.fromEntries(
    (Object.keys(save) as (keyof GameSave)[])
      .filter((field) => JSON.stringify(save[field]) !== JSON.stringify(previous[field]))
      .map((field) => [field, save[field]]),
  ) as Partial<GameSave>;
  if (!Object.keys(patch).length) return journal;
  const entries = [...journal.entries];
  const tail = entries.at(-1);
  const beforeTail = tail
    ? latestJournalSave({ ...journal, entries: entries.slice(0, -1) })
    : previous;
  if (tail && tail.attemptedRevision === undefined && tail.id !== sendingId &&
      economicSignature(beforeTail) === economicSignature(previous) &&
      economicSignature(previous) === economicSignature(save)) {
    entries[entries.length - 1] = { id: tail.id, patch: { ...tail.patch, ...patch } };
  } else {
    entries.push({ id: operationId(), patch });
  }
  return { ...journal, entries };
}

/** Persist this result before sending. An attempted request is immutable even
 * after a timeout or reload: the server may already have committed it. */
export function freezeHeadRequest(journal: CloudJournal): CloudJournal {
  const head = journal.entries[0];
  if (!head || head.attemptedRevision !== undefined) return journal;
  return {
    ...journal,
    entries: [{ ...head, attemptedRevision: journal.revision }, ...journal.entries.slice(1)],
  };
}

export function acknowledgeSnapshot(journal: CloudJournal, id: string, revision: number) {
  const first = journal.entries[0];
  if (!first || first.id !== id) throw new Error('Kayıt sırası uyuşmuyor.');
  return {
    revision,
    base: { ...journal.base, ...first.patch },
    entries: journal.entries.slice(1),
  };
}
