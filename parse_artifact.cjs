const fs = require('fs');

async function main() {
  const html = fs.readFileSync('/tmp/artifact.html', 'utf8');
  const urls = html.match(/https?:\/\/[^\s"'<>]+/g) || [];
  console.log('Unique URLs:', Array.from(new Set(urls)));

  const scripts = html.match(/<script[\s\S]*?<\/script>/g) || [];
  scripts.forEach((s, i) => {
    console.log(`--- Script ${i} (len=${s.length}) ---`);
    console.log(s.slice(0, 300));
  });
}

main().catch(console.error);
