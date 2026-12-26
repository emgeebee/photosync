/**
 * Paste this entire file into the browser DevTools console while you are on your
 * Synology Photos tab (same origin so cookies apply for /webapi/...).
 *
 * Before running: start the local server (`pnpm start`) and set SERVER_URL if needed.
 *
 * If DSM is HTTPS and the browser blocks http://localhost (mixed content), use an
 * HTTPS tunnel to your machine (e.g. ngrok) and set SERVER_URL to that URL.
 */

(async function photosyncCollectAndSend() {
  const SERVER_URL = "http://localhost:3847/api/files";
  const PAGE_SIZE = 100;
  /** General tag id (label). Set to null to omit filter (not all deployments support this). */
  const GENERAL_TAG_ID = 3;
  /** Optional epoch seconds; set to null to omit */
  const START_TIME = null;
  const END_TIME = null;

  const additional = JSON.stringify([
    "thumbnail",
    "resolution",
    "orientation",
    "video_convert",
    "video_meta",
    "address",
    "folder",
  ]);

  function buildBody(offset) {
    const body = new URLSearchParams();
    body.set("api", "SYNO.Foto.Browse.Item");
    body.set("method", "list");
    body.set("version", "4");
    body.set("offset", String(offset));
    body.set("limit", String(PAGE_SIZE));
    body.set("additional", additional);
    if (GENERAL_TAG_ID != null)
      body.set("general_tag_id", String(GENERAL_TAG_ID));
    if (START_TIME != null) body.set("start_time", String(START_TIME));
    if (END_TIME != null) body.set("end_time", String(END_TIME));
    return body;
  }

  const all = [];
  let offset = 0;

  for (;;) {
    const res = await fetch("/webapi/entry.cgi/SYNO.Foto.Browse.Item", {
      method: "POST",
      credentials: "include",
      headers: {
        "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
        accept: "*/*",
      },
      body: buildBody(offset),
    });

    const json = await res.json();
    if (!json.success) {
      console.error("Browse failed:", json);
      throw new Error(`Browse.Item failed: ${JSON.stringify(json)}`);
    }

    const payload = json.data ?? {};
    const items = Array.isArray(payload.list) ? payload.list : [];
    /** Total items in the filtered result set (not page size). */
    const reportedTotal =
      payload.total != null && payload.total !== ""
        ? Number(payload.total)
        : null;

    for (const item of items) {
      all.push(item);
    }

    console.log(
      `Fetched ${items.length} items (request offset=${offset}, api total=${reportedTotal ?? "?"}, collected=${all.length})`,
    );

    offset += items.length;

    if (items.length === 0) break;
    if (reportedTotal != null && offset >= reportedTotal) break;
    // If the API omits total, stop after a short page (last page).
    if (reportedTotal == null && items.length < PAGE_SIZE) break;
  }

  console.log(`Sending ${all.length} metadata record(s) to ${SERVER_URL}`);

  const post = await fetch(SERVER_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ files: all }),
  });

  const out = await post.json().catch(() => ({}));
  console.log("Server response:", post.status, out);
  return { count: all.length, server: out };
})();
