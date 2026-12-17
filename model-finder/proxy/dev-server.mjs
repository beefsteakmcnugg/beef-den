// Local test copy of the search helper: node dev-server.mjs  ->  http://localhost:8787
import http from 'node:http';
import worker from './worker.js';

const port = Number(process.env.PORT) || 8787;
http.createServer(async (req, res) => {
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
  const r = await worker.fetch(new Request(`http://localhost:${port}${req.url}`, {method: req.method, headers}), {YT_KEY: process.env.YT_KEY});
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(port, () => console.log(`Search helper on http://localhost:${port}`));
