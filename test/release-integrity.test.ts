import { expect, test } from "bun:test";
import { checksums, compareLedger, verifyAsset } from "../scripts/release-integrity";

const name = "rill-1.2.3.tgz";
const digest = "a".repeat(64);
const line = `${digest}  ${name}`;

test("a release identity admits only its recorded bytes", () => {
  const pins = checksums(line);
  verifyAsset(pins, name, digest);
  expect(() => verifyAsset(pins, name, "b".repeat(64))).toThrow(name);
  expect(() => verifyAsset(pins, "rill-compiler-1.2.3.tgz", digest)).toThrow("Unrecorded");
  expect(() => checksums(`${line}\n${"b".repeat(64)}  ${name}`)).toThrow("Duplicate");
  expect(() => checksums(`bad  ${name}`)).toThrow("Invalid");
});

test("the release ledger starts empty and records only what it verifies", async () => {
  const pins = checksums(await Bun.file("release/SHA256SUMS").text());
  expect(pins.size).toBe(0);
  expect(() => verifyAsset(pins, name, digest)).toThrow("Unrecorded");
});

test("a ledger entry keeps its bytes while its release line lives", () => {
  const previous = `${line}\n${"b".repeat(64)}  rill-compiler-1.2.3.tgz\n`;
  compareLedger(previous, previous);
  compareLedger(previous, "");
  compareLedger(previous, `${previous}${"c".repeat(64)}  rill-1.2.4.tgz\n`);
  compareLedger(previous, `${"b".repeat(64)}  rill-compiler-1.2.3.tgz\n`);
  expect(() => compareLedger(previous, `${"d".repeat(64)}  rill-1.2.3.tgz\n`)).toThrow(
    "rill-1.2.3.tgz",
  );
});

test("the ledger records stable releases only", () => {
  expect(() => checksums(`${digest}  rill-standard-1.2.3-dev.101.tgz`)).toThrow("Invalid");
});
