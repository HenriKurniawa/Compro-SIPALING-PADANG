const http = require('http');

const PORT = Number(process.env.PORT || 4000);

const server = http.createServer((req, res) => {
  const url = (req.url || '/').split('?')[0];

  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method === 'GET' && (url === '/health' || url === '/api/health' || url === '/')) {
    res.writeHead(200);
    res.end(
      JSON.stringify({
        success: true,
        status: 'ok',
        service: 'sipaling-backend',
        mode: 'placeholder',
        timestamp: new Date().toISOString(),
      }),
    );
    return;
  }

  res.writeHead(501);
  res.end(
    JSON.stringify({
      success: false,
      message: 'Backend endpoint belum diimplementasikan (placeholder aktif).',
      path: url,
    }),
  );
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`sipaling-backend placeholder listening on port ${PORT}`);
});
