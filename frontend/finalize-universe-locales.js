const fs = require('fs');
const path = require('path');

const DIST_DIR = path.join(__dirname, 'dist/mempool/browser');
const SOURCE_LOCALE_DIR = path.join(DIST_DIR, 'en-US');
const SHIPPED_SUBLOCALES = ['es', 'pt', 'zh'];

if (!fs.existsSync(SOURCE_LOCALE_DIR)) {
  console.error(`Expected source locale output at ${SOURCE_LOCALE_DIR}`);
  process.exit(1);
}

// Promote en-US build to the output root so "/" serves English directly
// while "/es/", "/pt/", and "/zh/" serve localized builds cleanly.
for (const entry of fs.readdirSync(SOURCE_LOCALE_DIR)) {
  const src = path.join(SOURCE_LOCALE_DIR, entry);
  const dst = path.join(DIST_DIR, entry);
  if (fs.existsSync(dst)) {
    fs.rmSync(dst, { recursive: true, force: true });
  }
  fs.renameSync(src, dst);
}
fs.rmSync(SOURCE_LOCALE_DIR, { recursive: true, force: true });

// Remove duplicate third-party license notices inside sublocale folders;
// the footer links to the root /3rdpartylicenses.txt for all locales.
for (const locale of SHIPPED_SUBLOCALES) {
  const localeDir = path.join(DIST_DIR, locale);
  const indexPath = path.join(localeDir, 'index.html');
  if (!fs.existsSync(indexPath)) {
    console.error(`Missing localized build output for "${locale}" at ${indexPath}`);
    process.exit(1);
  }
  const dupLicense = path.join(localeDir, '3rdpartylicenses.txt');
  if (fs.existsSync(dupLicense)) {
    fs.rmSync(dupLicense, { force: true });
  }
}

console.log(`Finalized Universe localized build: root (en) + ${SHIPPED_SUBLOCALES.join(', ')}`);
