import { describe, expect, it } from "vitest";
import { InboxMapper } from "./inbox.mapper";

describe("InboxMapper", () => {
  it("converte a mensagem na linha, com a data em ISO", () => {
    const row = InboxMapper.toPersistence({
      messageId: "event-1",
      consumer: "api.stock-release",
      processedAt: new Date("2026-01-01T10:00:00.123Z"),
    });

    expect(row).toEqual({
      messageId: "event-1",
      consumer: "api.stock-release",
      processedAt: "2026-01-01T10:00:00.123Z",
    });
  });
});
