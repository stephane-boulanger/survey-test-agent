// Puts a survey file into the LimeSurvey of this computer and opens it to answers.

import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { fileOf, type Row } from "./survey-file.ts";

export const ORIGIN = "http://127.0.0.1:8090";
const here = (name: string) => fileURLToPath(new URL(name, import.meta.url));

function inside(service: string, command: string[], input = ""): Promise<string> {
  return new Promise((done, failed) => {
    const child = execFile("docker-compose", ["-f", here("compose.yml"), "--env-file", here(".env"), "exec", "-T", service, ...command], (error, out, problem) => (error ? failed(new Error(`LimeSurvey: ${problem || out}`)) : done(out.trim())));
    child.stdin!.end(input);
  });
}

async function api(method: string, ...params: unknown[]): Promise<unknown> {
  const response = await fetch(`${ORIGIN}/index.php/admin/remotecontrol`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: 1, method, params }) });
  const { result, error } = (await response.json()) as { result: unknown; error: unknown };
  if (error) throw new Error(`${method}: ${JSON.stringify(error)}`);
  return result;
}

let session: Promise<string> | undefined;
async function connect(): Promise<string> {
  process.loadEnvFile(here(".env"));
  // The API is off by default. It is only reachable from this computer.
  await inside("db", ["sh", "-c", `mariadb -ulimesurvey -p"$MARIADB_PASSWORD" limesurvey -e "REPLACE INTO lime_settings_global (stg_name, stg_value) VALUES ('RPCInterface', 'json')"`]);
  const key = await api("get_session_key", "admin", process.env.ADMIN_PASSWORD);
  if (typeof key !== "string") throw new Error("LimeSurvey refused the connection.");
  return key;
}

/** Replaces the survey with this number, if there is one. */
export async function publish(sid: number, rows: Row[]): Promise<void> {
  const key = await (session ??= connect());
  await api("delete_survey", key, sid);
  const file = `/tmp/${sid}.tsv`;
  const imported = await inside("limesurvey", ["sh", "-c", `cat > ${file} && cd /var/www/html && php application/commands/console.php importsurvey ${file}`], fileOf(sid, rows));
  if (imported !== String(sid)) throw new Error(`Import of ${sid}: ${imported.slice(0, 500)}`);
  const opened = (await api("activate_survey", key, sid)) as { status?: string };
  if (opened.status !== "OK") throw new Error(`Opening ${sid}: ${JSON.stringify(opened)}`);
}
