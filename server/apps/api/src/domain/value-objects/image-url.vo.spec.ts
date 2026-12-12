import { describe, expect, it } from "vitest";
import { expectLeft, expectRight } from "@test/helpers/either";
import { InvalidValueError } from "../errors/shared.errors";
import { ImageUrl } from "./image-url.vo";

describe("ImageUrl", () => {
  describe("of", () => {
    it.each([
      "http://localhost:4566/shop-products/products/0193a000-0003-7000-8000-000000000001.webp",
      "https://cdn.example.com/img.webp",
      "https://cdn.example.com/img.webp?v=2",
    ])("aceita %s", (raw) => {
      expect(expectRight(ImageUrl.of(raw)).value).toBe(raw);
    });

    it("remove espaços nas pontas", () => {
      expect(expectRight(ImageUrl.of("  https://cdn.example.com/a.webp \n")).value).toBe(
        "https://cdn.example.com/a.webp",
      );
    });

    it("aceita exatamente o tamanho máximo", () => {
      const base = "https://cdn.example.com/";
      const raw = base + "a".repeat(ImageUrl.MAX_LENGTH - base.length);
      expect(expectRight(ImageUrl.of(raw)).value).toHaveLength(ImageUrl.MAX_LENGTH);
    });

    it.each([
      ["vazio", ""],
      ["sem protocolo", "cdn.example.com/a.webp"],
      ["caminho relativo", "/products/a.webp"],
      ["outro protocolo", "ftp://cdn.example.com/a.webp"],
      ["javascript:", "javascript:alert(1)"],
      ["data:", "data:image/webp;base64,AAAA"],
      ["longo demais", "https://cdn.example.com/" + "a".repeat(ImageUrl.MAX_LENGTH)],
    ])("rejeita %s", (_, raw) => {
      const error = expectLeft(ImageUrl.of(raw));
      expect(error).toBeInstanceOf(InvalidValueError);
      expect(error).toMatchObject({ field: "ImageUrl" });
    });
  });

  it("restore não valida (o valor vem do banco)", () => {
    expect(ImageUrl.restore("qualquer").value).toBe("qualquer");
  });

  it("compara por valor", () => {
    const a = expectRight(ImageUrl.of("https://cdn.example.com/a.webp"));
    const b = expectRight(ImageUrl.of("https://cdn.example.com/a.webp"));
    expect(a.equals(b)).toBe(true);
  });
});
