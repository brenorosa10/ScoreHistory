import { describe, expect, it } from "vitest";
import { drawCount, h2hScore, h2hTone, recordSummary, winRatePercent, winRateTone } from "@/lib/record";

describe("win rate and draws", () => {
  it("excludes draws from the percentage and names them in the record", () => {
    const wins = 2;
    const losses = 1;
    const played = 4;
    const draws = drawCount(played, wins, losses);

    expect(draws).toBe(1);
    expect(winRatePercent(wins, losses)).toBe(67);
    expect(recordSummary(wins, draws, losses)).toBe("2 vitórias · 1 empate · 1 derrota");
    expect(h2hScore(wins, losses, draws)).toBe("2-1 · 1 empate");
  });

  it("uses an explicit draws count when the API sends one", () => {
    expect(drawCount(4, 2, 1, 1)).toBe(1);
    expect(winRatePercent(0, 0)).toBe(0);
    expect(recordSummary(2, 0, 1)).toBe("2 vitórias · 1 derrota");
    expect(h2hScore(2, 0, 0)).toBe("2-0");
  });

  it("colors the head to head from wins and losses", () => {
    expect(h2hTone(3, 1, 4)).toBe("ahead");
    expect(h2hTone(1, 1, 2)).toBe("tied");
    expect(h2hTone(0, 2, 2)).toBe("behind");
    expect(h2hTone(0, 0, 0)).toBe("none");
  });

  it("bands the win rate for the stats screen", () => {
    expect(winRateTone(70, 10)).toBe("high");
    expect(winRateTone(50, 4)).toBe("mid");
    expect(winRateTone(20, 5)).toBe("low");
    expect(winRateTone(0, 0)).toBe("none");
  });

  it("rounds halves away from zero", () => {
    expect(winRatePercent(1, 1)).toBe(50);
    expect(winRatePercent(1, 7)).toBe(13);
  });
});
