const http = require("http");
const fs = require("fs");
const path = require("path");

// Daftar sumber RSS. Boleh ditambah/diganti. Sumber yang gagal dilewati otomatis.
const FEEDS = [
  { name: "FXStreet", url: "https://www.fxstreet.com/rss/news" },
  { name: "Investing.com", url: "https://www.investing.com/rss/news.rss" },
  { name: "Federal Reserve", url: "https://www.federalreserve.gov/feeds/press_all.xml" },
  { name: "BLS (CPI/NFP)", url: "https://www.bls.gov/feed/bls_latest.rss" }
];

let cache = { updated: null, items: [] };

const clean = (s) => (s || "")
  .replace(/<!\[CDATA\[|\]\]>/g, "")
  .replace(/<[^>]*>/g, "")
  .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();

const tag = (block, t) => {
  const m = block.match(new RegExp("<" + t + "[^>]*>([\\s\\S]*?)</" + t + ">", "i"));
  return m ? clean(m[1]) : "";
};

function parse(xml, source) {
  const blocks = xml.match(/<(item|entry)[\s\S]*?<\/(item|entry)>/gi) || [];
  return blocks.slice(0, 15).map((b) => {
    let link = tag(b, "link");
    if (!link) {
      const m = b.match(/<link[^>]*href="([^"]+)"/i);
      link = m ? m[1] : "";
    }
    const date = new Date(tag(b, "pubDate") || tag(b, "updated") || tag(b, "dc:date") || Date.now());
    return { source, title: tag(b, "title"), link, time: isNaN(date) ? Date.now() : date.getTime() };
  }).filter((i) => i.title && i.link.startsWith("http"));
}

async function refresh() {
  const results = await Promise.allSettled(FEEDS.map(async (f) => {
    const r = await fetch(f.url, { headers: { "User-Agent": "Mozilla/5.0 (WebBeritaGold)" }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(f.name + " " + r.status);
    return parse(await r.text(), f.name);
  }));
  const items = results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  if (items.length) {
    items.sort((a, b) => b.time - a.time);
    cache = { updated: Date.now(), items: items.slice(0, 60) };
  }
}
refresh();
setInterval(refresh, 60 * 1000);

http.createServer((req, res) => {
  if (req.url.startsWith("/api/news")) {
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    return res.end(JSON.stringify(cache));
  }
  fs.readFile(path.join(__dirname, "index.html"), (err, data) => {
    if (err) { res.writeHead(500); return res.end("Error"); }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(data);
  });
}).listen(process.env.PORT || 3000);
