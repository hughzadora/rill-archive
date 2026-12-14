export function checksums(text: string) {
  const entries = new Map<string, string>();
  // The ledger starts empty: the first stable release appends its own batch.
  if (text.trim().length === 0) return entries;
  for (const line of text.trimEnd().split("\n")) {
    const match = /^([a-f0-9]{64})  (rill(?:-compiler|-standard)?-\d+\.\d+\.\d+\.tgz)$/.exec(line);
    if (!match) throw new Error("Invalid release checksum entry");
    const [, digest, name] = match;
    if (entries.has(name)) throw new Error(`Duplicate release identity: ${name}`);
    entries.set(name, digest);
  }
  return entries;
}

export function verifyAsset(entries: Map<string, string>, name: string, digest: string) {
  if (entries.get(name) !== digest) throw new Error(`Unrecorded or changed artifact: ${name}`);
}

// The ledger is append-only in what it records: an entry may leave only when
// its release line retires, and a surviving entry keeps its bytes. Comparing
// the whole file would refuse a retirement that the release line requires.
export function compareLedger(previous: string, next: string) {
  const kept = checksums(previous);
  const current = checksums(next);
  for (const [name, digest] of kept) {
    if (current.has(name) && current.get(name) !== digest) {
      throw new Error(`The recorded bytes of ${name} changed`);
    }
  }
}
