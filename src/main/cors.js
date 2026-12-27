// Rende leggibile il suono di qualunque stream: il server non sempre dà il permesso.
function withCors(headers) {
  const out = {};
  for (const [name, value] of Object.entries(headers || {})) {
    if (name.toLowerCase() !== 'access-control-allow-origin') out[name] = value;
  }
  out['Access-Control-Allow-Origin'] = ['*'];
  return out;
}

module.exports = { withCors };
