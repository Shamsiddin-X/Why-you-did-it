const fs = require('node:fs');
const html = fs.readFileSync('index.html', 'utf8');
const start = html.indexOf('// The same parser');
const end = html.indexOf('</script>', start);
if (start < 0 || end < start) throw Error('Embedded parser missing');
const engine = fs.readFileSync('engine.js', 'utf8');
fs.writeFileSync('index.html', html.slice(0, start) + engine + html.slice(end));
