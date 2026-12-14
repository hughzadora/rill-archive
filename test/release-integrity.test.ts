import { expect, test } from "bun:test";
import { checksums, verifyAsset } from "../scripts/release-integrity";

const name = "rill-0.8.0.tgz";
const digest = "a".repeat(64);
const line = `${digest}  ${name}`;

test("a release identity admits only its recorded bytes", () => {
  const pins = checksums(line);
  verifyAsset(pins, name, digest);
  expect(() => verifyAsset(pins, name, "b".repeat(64))).toThrow(name);
  expect(() => verifyAsset(pins, "rill-compiler-0.8.0.tgz", digest)).toThrow("Unrecorded");
  expect(() => checksums(`${line}\n${"b".repeat(64)}  ${name}`)).toThrow("Duplicate");
  expect(() => checksums(`bad  ${name}`)).toThrow("Invalid");
});

test("the coordinated candidate preserves the historical archives", async () => {
  const pins = checksums(await Bun.file("release/SHA256SUMS").text());
  verifyAsset(pins, name, "01494ca8521b695b4483810b19eb19cd34551f6644a28d121b8dd8afd9521363");
  verifyAsset(
    pins,
    "rill-compiler-0.8.0.tgz",
    "ed256e8d4528e1eba508a3f2ced11bd6df5adfacfb222eccc3da91d505c1b4bb",
  );
  verifyAsset(
    pins,
    "rill-standard-0.0.100.tgz",
    "f957ec364fefc49e46bfef3bd6be52898357c8b429b997b47270a1e5caf651cd",
  );
});

test("recorded development builds reject different bytes", () => {
  const archive = "rill-standard-0.1.0-dev.101.tgz";
  const pins = checksums(`${digest}  ${archive}`);
  expect(() => verifyAsset(pins, archive, "0".repeat(64))).toThrow("changed");
});
