import { execSync } from "node:child_process";
import type { TestProject } from "vitest/node";

export type LocalSupabase = {
  apiUrl: string;
  dbUrl: string;
  publishableKey: string;
  jwtSecret: string;
};

declare module "vitest" {
  export interface ProvidedContext {
    supabase: LocalSupabase;
  }
}

/** 設定只取自本機 Supabase CLI，不讀 .env，避免誤連雲端資料庫。 */
export default function setup(project: TestProject) {
  const output = execSync("npx supabase status -o json", {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  const status = JSON.parse(output.slice(output.indexOf("{")));
  const config: LocalSupabase = {
    apiUrl: status.API_URL,
    dbUrl: status.DB_URL,
    publishableKey: status.PUBLISHABLE_KEY,
    jwtSecret: status.JWT_SECRET,
  };
  for (const url of [config.apiUrl, config.dbUrl]) {
    if (!["127.0.0.1", "localhost"].includes(new URL(url).hostname)) {
      throw new Error("資料庫測試只能使用本機 Supabase");
    }
  }
  project.provide("supabase", config);
}
