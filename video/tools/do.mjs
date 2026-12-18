// Explorer'ga buyruq yuboradi (UTF-8 to'g'ri yetib borishi uchun curl o'rniga).
//   node tools/do.mjs '{"click":"Kirish"}'      — ‘ kabi escape'lar ham ishlaydi
const body = process.argv[2] ?? '{}';
JSON.parse(body);
const port = process.env.EXPLORER_PORT ?? 8799;
const r = await fetch(`http://127.0.0.1:${port}/do`, { method: 'POST', body: Buffer.from(body, 'utf8') });
console.log(await r.text());
