// doble_supabase.mjs — Doble LOCAL de Supabase para las pruebas del script
// de importación. Simula, solo en memoria y solo en 127.0.0.1, los dos
// servicios que el script usa de verdad:
//   - Storage: HEAD y POST /storage/v1/object/<bucket>/<ruta>
//     (POST con x-upsert: false responde error si el objeto ya existe)
//   - PostgREST: GET y PATCH /rest/v1/gyste_profiles con los filtros
//     mínimos que el script envía (id=eq., is_demo=eq.true, select=).
// No es Supabase ni pretende serlo: es un entorno simulado para probar la
// lógica del script (mapeo, idempotencia, salvaguardas) sin tocar
// producción. La ejecución real es responsabilidad de ChatGPT.

import http from 'node:http';

export function crearDoble(perfilesIniciales) {
  const objetos = new Map(); // "bucket/ruta" -> Buffer
  const perfiles = new Map(); // id -> {id, username, is_demo, avatar_url}
  for (const p of perfilesIniciales) perfiles.set(p.id, { ...p });
  const registro = { subidas: 0, parches: 0 };

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const ruta = decodeURIComponent(url.pathname);

    // ---------------- Storage ----------------
    const mObj = ruta.match(/^\/storage\/v1\/object\/(.+)$/);
    if (mObj) {
      const clave = mObj[1];
      if (req.method === 'HEAD') {
        res.writeHead(objetos.has(clave) ? 200 : 404);
        return res.end();
      }
      if (req.method === 'POST') {
        const chunks = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
          if (objetos.has(clave) && req.headers['x-upsert'] !== 'true') {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ error: 'Duplicate', message: 'The resource already exists' }));
          }
          objetos.set(clave, Buffer.concat(chunks));
          registro.subidas++;
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ Key: clave }));
        });
        return;
      }
      res.writeHead(405);
      return res.end();
    }

    // ---------------- PostgREST: gyste_profiles ----------------
    if (ruta === '/rest/v1/gyste_profiles') {
      const idEq = (url.searchParams.get('id') || '').replace(/^eq\./, '');
      const demoEq = url.searchParams.get('is_demo');
      if (req.method === 'GET') {
        const fila = perfiles.get(idEq);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify(fila ? [fila] : []));
      }
      if (req.method === 'PATCH') {
        const chunks = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
          const fila = perfiles.get(idEq);
          const coincideDemo = demoEq === null || demoEq === `eq.${fila && fila.is_demo}`;
          if (!fila || !coincideDemo) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end('[]');
          }
          const cuerpo = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (typeof cuerpo.avatar_url === 'string') fila.avatar_url = cuerpo.avatar_url;
          registro.parches++;
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify([fila]));
        });
        return;
      }
      res.writeHead(405);
      return res.end();
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ message: 'ruta no simulada' }));
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({
        puerto: server.address().port,
        objetos,
        perfiles,
        registro,
        cerrar: () => new Promise((r) => server.close(r)),
      });
    });
  });
}
