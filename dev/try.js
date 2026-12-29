// 사용법: deno run -A --config supabase/functions/api/deno.json dev/try.js <주소> ...
import { fetchPage, robotsStatus } from "../supabase/functions/api/lib/fetcher.js";
import { extract } from "../supabase/functions/api/lib/extract.js";
for (const u of Deno.args) {
  try {
    const p = await fetchPage(u), t = performance.now(), r = extract(p.text, p.url);
    console.log(`\n== ${u}\n${r.method} ${r.items.length}개, ${Math.round(performance.now() - t)}ms, robots=${await robotsStatus(u)}, ${r.pattern ?? ""}${r.linkless ? " (주소 없음)" : ""}`);
    for (const i of r.items.slice(0, 5)) console.log("  ", i.key, "|", i.title.slice(0, 60), "|", i.date, i.tags?.join(","), i.org ?? "", i.deadline ?? "", i.url);
    for (const c of r.candidates ?? []) console.log("   후보", c.count, c.pattern.slice(0, 90), "|", c.sample[0]?.slice(0, 30));
  } catch (e) { console.log(`\n== ${u}\n실패: ${e.message}`); }
}
