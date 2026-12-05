import fs from "node:fs";
import path from "node:path";
import { validateConfig, type ScoringConfig } from "@/lib/leadscorer/config";

export const fixture = (name: string) => fs.readFileSync(path.join(__dirname, "fixtures", name), "utf8");

export function realConfig(): ScoringConfig {
  return validateConfig(JSON.parse(fs.readFileSync(path.join(__dirname, "..", "scoring.config.json"), "utf8")));
}

export const NOW = new Date("2026-12-05T12:00:00Z");
