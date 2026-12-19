// Servidor local. Na Vercel, quem responde é api/[...path].js com o mesmo handler.
const http = require('http');
const { handler, store } = require('./lib/app');

const PORT = process.env.PORT || 3210;
http.createServer(handler).listen(PORT, () =>
  console.log(`Área de membros em http://localhost:${PORT} (modo ${store.mode})`));
