const cors = require('cors');
const express = require('express');
const helmet = require('helmet');
const swaggerUi = require('swagger-ui-express');
const config = require('./config');
const { buildOpenApi } = require('./docs/openapi');
const { notFound, errorHandler } = require('./middleware/errors');
const { router, endpoints } = require('./routes');

const app = express();
const openapi = buildOpenApi(endpoints);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    // Server lokal diakses lewat HTTP biasa, HTTPS ditangani Cloudflare / Nginx.
    contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } },
  }),
);
app.use(cors({ origin: config.corsOrigins.includes('*') ? '*' : config.corsOrigins }));
app.use(
  express.json({
    limit: '100kb',
    verify: (req, res, buffer) => {
      if (req.url.endsWith('/webhooks/whatsapp')) req.rawBody = buffer; // untuk memeriksa tanda tangan Meta
    },
  }),
);
app.use(express.urlencoded({ extended: false, limit: '10kb' }));

const api = express.Router();
api.get('/openapi.json', (req, res) => res.json(openapi));
api.use('/docs', swaggerUi.serve, swaggerUi.setup(openapi));
api.use(router);

app.use('/api', api); // lewat gateway Nginx
app.use('/', api); // langsung ke port backend
app.use(notFound);
app.use(errorHandler);

module.exports = app;
