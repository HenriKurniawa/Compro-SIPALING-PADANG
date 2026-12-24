// Dokumen OpenAPI dibuat langsung dari daftar endpoint, jadi selalu sama dengan kodenya.
const { z } = require('zod');

const jsonSchema = (schema) => {
  const { $schema, ...rest } = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' });
  return rest;
};

function buildOpenApi(endpoints) {
  const paths = {};
  for (const { method, path, roles, tag, summary, query, body, status } of endpoints) {
    const parameters = [...path.matchAll(/:(\w+)/g)].map(([, name]) => ({
      name, in: 'path', required: true, schema: { type: 'string' },
    }));
    if (query) {
      const { properties = {}, required = [] } = jsonSchema(query);
      for (const [name, schema] of Object.entries(properties)) {
        parameters.push({ name, in: 'query', required: required.includes(name), schema });
      }
    }
    const access = Array.isArray(roles) && (roles.length ? `Role: ${roles.join(', ')}.` : 'Semua role yang sudah login.');
    const url = path.replace(/:(\w+)/g, '{$1}');
    paths[url] ??= {};
    paths[url][method] = {
      tags: [tag],
      summary,
      ...(access ? { description: access, security: [{ bearer: [] }] } : {}),
      ...(parameters.length ? { parameters } : {}),
      ...(body ? { requestBody: { required: true, content: { 'application/json': { schema: jsonSchema(body) } } } } : {}),
      responses: {
        [status ?? 200]: { description: 'Berhasil (204 bila tidak ada isi)' },
        '4XX': { description: 'Gagal: { "message": "teks untuk pengguna" }' },
      },
    };
  }
  return {
    openapi: '3.1.0',
    info: { title: 'SiPaling NasPad API', version: '1.0.0' },
    servers: [{ url: '/api' }],
    components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
    paths,
  };
}

module.exports = { buildOpenApi };
