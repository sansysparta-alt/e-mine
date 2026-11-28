import { describe, expect, it } from "vitest";
import { codeDuQr } from "./code-qr";

const CODE = "0123456789abcdef0123456789abcdef";

describe("codeDuQr", () => {
  it("lit le code dans l'adresse publique du QR", () => {
    expect(codeDuQr(`http://localhost:3000/verifier/${CODE}`)).toBe(CODE);
    expect(codeDuQr(`https://e-mine.test/fr/verifier/${CODE.toUpperCase()}?source=qr`)).toBe(CODE);
  });

  it("accepte le code seul", () => {
    expect(codeDuQr(` ${CODE} `)).toBe(CODE);
  });

  it("laisse un numéro de document ou de demande à la recherche par numéro", () => {
    expect(codeDuQr("DEM-2026-000016")).toBeNull();
    expect(codeDuQr("AUT-CARR-2026-000003")).toBeNull();
    expect(codeDuQr(`http://localhost:3000/verifier/${CODE}0`)).toBeNull();
  });
});
