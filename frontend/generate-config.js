var fs = require('fs');
const { spawnSync } = require('child_process');
const { bindRuntimeConfigScript } = require('./runtime-config-script.cjs');

const CONFIG_FILE_NAME = 'mempool-frontend-config.json';
const GENERATED_CONFIG_FILE_NAME = 'src/resources/config.js';
const GENERATED_TEMPLATE_CONFIG_FILE_NAME = 'src/resources/config.template.js';
const GENERATED_CUSTOMIZATION_FILE_NAME = 'src/resources/customize.js';

let settings = [];
let configContent = {};
let gitCommitHash = '';
let packetJsonVersion = '';
let customConfig;
let customConfigContent;

try {
  const rawConfig = fs.readFileSync(CONFIG_FILE_NAME);
  configContent = JSON.parse(rawConfig);
  console.log(`${CONFIG_FILE_NAME} file found, using provided config`);
} catch (e) {
  if (e.code !== 'ENOENT') {
    throw new Error(e);
  } else {
    console.log(`${CONFIG_FILE_NAME} file not found, using default config`);
  }
}

if (configContent && configContent.CUSTOMIZATION) {
  try {
    customConfig = readConfig(configContent.CUSTOMIZATION);
    customConfigContent = JSON.parse(customConfig);
  } catch {
    console.log(`failed to load customization config from ${configContent.CUSTOMIZATION}`);
  }
}

const baseModuleName = configContent.BASE_MODULE || 'mempool';
const customBuildName = (customConfigContent && customConfigContent.enterprise) ? ('.' + customConfigContent.enterprise) : '';
const indexFilePath = 'src/index.' + baseModuleName + customBuildName + '.html';

try {
  fs.copyFileSync(indexFilePath, 'src/index.html');
  console.log('Copied ' + indexFilePath + ' to src/index.html');
} catch (e) {
  console.log('Error copying the index file');
  throw new Error(e);
}

// Inject theme manifest if it exists (created by generate-themes.js)
const THEME_MANIFEST_FILE = 'theme-manifest.json';
let themeFiles = null;
try {
  const themeManifest = fs.readFileSync(THEME_MANIFEST_FILE, 'utf-8');
  themeFiles = JSON.parse(themeManifest);
  let indexHtml = fs.readFileSync('src/index.html', 'utf-8');
  const script = `  <script>window.__env=window.__env||{};window.__env.THEME_FILES=${JSON.stringify(themeFiles)};</script>`;
  indexHtml = indexHtml.replace('</head>', `${script}\n</head>`);
  fs.writeFileSync('src/index.html', indexHtml);
  console.log('Injected theme manifest into src/index.html:', themeFiles);
} catch (e) {
  if (e.code !== 'ENOENT') {
    console.log('Warning: Could not inject theme manifest:', e.message);
  }
}

try {
  const packageJson = fs.readFileSync('package.json');
  packetJsonVersion = JSON.parse(packageJson).version;
  console.log(`mempool version ${packetJsonVersion}`);
} catch (e) {
  throw new Error(e);
}

if (process.env.WATCH_ONLY_SOURCE_PROFILES && !configContent.WATCH_ONLY_SOURCE_PROFILES) {
  try {
    configContent.WATCH_ONLY_SOURCE_PROFILES = JSON.parse(process.env.WATCH_ONLY_SOURCE_PROFILES);
    console.log('Loaded WATCH_ONLY_SOURCE_PROFILES from environment');
  } catch (e) {
    console.log('Warning: Invalid WATCH_ONLY_SOURCE_PROFILES JSON in environment:', e.message);
  }
}

for (const setting in configContent) {
  settings.push({
    key: setting,
    value: configContent[setting]
  });
}

if (process.env.DOCKER_COMMIT_HASH) {
  gitCommitHash = process.env.DOCKER_COMMIT_HASH;
} else {
  try {
    const gitRevParse = spawnSync('git', ['rev-parse', '--short', 'HEAD']);
    if (!gitRevParse.error) {
      const output = gitRevParse.stdout.toString('utf-8').replace(/[\n\r\s]+$/, '');
      gitCommitHash = output ? output : '?';
      console.log(`mempool revision ${gitCommitHash}`);
    } else if (gitRevParse.error.code === 'ENOENT') {
      console.log('git not found, cannot parse git hash');
      gitCommitHash = '?';
    }
  } catch (e) {
    console.log('Could not load git commit info: ' + e.message);
    gitCommitHash = '?';
  }
}

const themeBootSnippet = themeFiles
  ? `\n    window.__env.THEME_FILES = ${JSON.stringify(themeFiles)};\n    try { var t = window.localStorage && window.localStorage.getItem('theme-preference'); if (t !== 'dark' && t !== 'contrast') { t = t !== 'light' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : null; } if (t && window.__env.THEME_FILES[t] && typeof document !== 'undefined' && document.head && !document.getElementById('universe-theme-link')) { var l = document.createElement('link'); l.id = 'universe-theme-link'; l.rel = 'stylesheet'; l.href = '/' + window.__env.THEME_FILES[t]; document.head.appendChild(l); document.documentElement.dataset.theme = t; document.addEventListener('DOMContentLoaded', function () { if (l.parentNode === document.head) { document.head.appendChild(l); } }, { once: true }); } } catch (e) {}`
  : '';

const newConfig = `(function (window) {
  window.__env = window.__env || {};${settings.reduce((str, obj) => `${str}
    window.__env.${obj.key} = ${typeof obj.value === 'string' ? `'${obj.value}'` : isJsonObject(obj.value) ? JSON.stringify(obj.value) : obj.value};`, '')}
    window.__env.GIT_COMMIT_HASH = '${gitCommitHash}';
    window.__env.PACKAGE_JSON_VERSION = '${packetJsonVersion}';${themeBootSnippet}
  }((typeof global !== 'undefined') ? global : this));`;

// An object setting (UNIVERSE_CHAIN_NETWORKS) is substituted as a quoted JSON
// string in the Docker template, so an unset variable renders '' rather than
// a syntax error; the frontend parses the string.
function isJsonObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const newConfigTemplate = `(function (window) {
  window.__env = window.__env || {};${settings.reduce((str, obj) => `${str}
    window.__env.${obj.key} = ${typeof obj.value === 'string' || isJsonObject(obj.value) ? `'\${__${obj.key}__}'` : `\${__${obj.key}__}`};`, '')}
    window.__env.GIT_COMMIT_HASH = '${gitCommitHash}';
    window.__env.PACKAGE_JSON_VERSION = '${packetJsonVersion}';
  }(this));`;

function readConfig(path) {
  try {
    const currentConfig = fs.readFileSync(path).toString().trim();
    return currentConfig;
  } catch {
    return false;
  }
}

function writeConfig(path, config) {
  try {
    fs.writeFileSync(path, config, 'utf8');
  } catch (e) {
    throw new Error(e);
  }
}

function writeConfigTemplate(path, config) {
  try {
    fs.writeFileSync(path, config, 'utf8');
  } catch (e) {
    throw new Error(e);
  }
}

writeConfigTemplate(GENERATED_TEMPLATE_CONFIG_FILE_NAME, newConfigTemplate);

const currentConfig = readConfig(GENERATED_CONFIG_FILE_NAME);

let customConfigJs = '';
if (customConfig) {
  console.log(`Customizing frontend using ${configContent.CUSTOMIZATION}`);
  customConfigJs = `(function (window) {
    window.__env = window.__env || {};
    window.__env.customize = ${customConfig};
    }((typeof global !== 'undefined') ? global : this));
  `;
}
writeConfig(GENERATED_CUSTOMIZATION_FILE_NAME, customConfigJs);

if (currentConfig && currentConfig === newConfig) {
  console.log(`No configuration updates, skipping ${GENERATED_CONFIG_FILE_NAME} file update`);
} else if (!currentConfig) {
  console.log(`${GENERATED_CONFIG_FILE_NAME} file not found, creating new config file`);
  console.log('CONFIG: ', newConfig);
  writeConfig(GENERATED_CONFIG_FILE_NAME, newConfig);
  console.log(`${GENERATED_CONFIG_FILE_NAME} file saved`);
} else {
  console.log(`Configuration changes detected, updating ${GENERATED_CONFIG_FILE_NAME} file`);
  console.log('OLD CONFIG: ', currentConfig);
  console.log('NEW CONFIG: ', newConfig);
  writeConfig(GENERATED_CONFIG_FILE_NAME, newConfig);
  console.log(`${GENERATED_CONFIG_FILE_NAME} file updated`);
}

// The stable runtime mount filename remains unchanged; only its bootstrap
// cache key follows the exact generated config bytes for this artifact.
const boundConfig = bindRuntimeConfigScript(
  fs.readFileSync('src/index.html', 'utf8'),
  fs.readFileSync(GENERATED_CONFIG_FILE_NAME),
);
fs.writeFileSync('src/index.html', boundConfig.html, 'utf8');
console.log(`Runtime config bootstrap cache epoch ${boundConfig.sha256}`);
