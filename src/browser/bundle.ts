// Builds the survey into one HTML text, script and styles included, so a test needs neither a server nor a port.

import { fileURLToPath } from "node:url";
import { build } from "vite";

export async function bundleSurvey(): Promise<string> {
  const root = fileURLToPath(new URL("../..", import.meta.url));
  const result = await build({ root, configFile: false, logLevel: "error", build: { write: false, rollupOptions: { input: `${root}survey.html` }, modulePreload: false } });
  const output = (Array.isArray(result) ? result : [result]).flatMap((r) => ("output" in r ? r.output : []));
  const page = output.find((f) => f.type === "asset" && f.fileName.endsWith(".html"));
  const script = output.find((f) => f.type === "chunk");
  const style = output.find((f) => f.type === "asset" && f.fileName.endsWith(".css"));
  if (page?.type !== "asset" || script?.type !== "chunk" || style?.type !== "asset") throw new Error("The survey did not build into one page, one script and one style sheet.");
  return String(page.source)
    .replace(/<script[^>]*src=[^>]*><\/script>/, "")
    .replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${String(style.source)}</style>`)
    .replace("</body>", () => `<script type="module">${script.code.replaceAll("</script", "<\\/script")}</script></body>`);
}
