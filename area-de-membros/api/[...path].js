// Função serverless da Vercel: todas as rotas /api/* caem aqui.
const { handler } = require('../lib/app');
module.exports = handler;
