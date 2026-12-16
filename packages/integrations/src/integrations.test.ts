import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decrypt, encrypt, extractJsonArray, verifyMetaSignature } from "./index";

describe("integraciones", () => {
  it("verifica la firma de Meta", () => {
    const body = '{"a":1}';
    const sig = "sha256=" + createHmac("sha256", "s3cret").update(body).digest("hex");
    expect(verifyMetaSignature(body, sig, "s3cret")).toBe(true);
    expect(verifyMetaSignature(body, sig, "otro")).toBe(false);
    expect(verifyMetaSignature(body, null, "s3cret")).toBe(false);
  });
  it("cifra y descifra credenciales", () => {
    process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
    expect(decrypt(encrypt("token-123"))).toBe("token-123");
  });
  it("extrae JSON de la respuesta del modelo", () => {
    expect(extractJsonArray('Aquí está:\n[{"name":"A","price":10}]')).toHaveLength(1);
    expect(extractJsonArray("sin json")).toEqual([]);
  });
});
