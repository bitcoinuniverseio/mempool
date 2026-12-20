const fs = require('fs');

let PROXY_CONFIG;
let configContent;

const CONFIG_FILE_NAME = 'mempool-frontend-config.json';

try {
    const rawConfig = fs.readFileSync(CONFIG_FILE_NAME);
    configContent = JSON.parse(rawConfig);
    console.log(`${CONFIG_FILE_NAME} file found, using provided config`);
} catch (e) {
    console.log(e);
    if (e.code !== 'ENOENT') {
      throw new Error(e);
  } else {
      console.log(`${CONFIG_FILE_NAME} file not found, using default config`);
  }
}

PROXY_CONFIG = [
    // On-chain art decoded by the gateway. Set UNIVERSE_ART_DEV to a local art
    // service (for example http://127.0.0.1:8098) before production has it.
    ...(process.env.UNIVERSE_ART_DEV ? [{
        context: ['/api/v1/art/**'],
        target: process.env.UNIVERSE_ART_DEV,
        changeOrigin: true,
    }] : []),
    // Collections, tokens and artwork. Production serves these from the
    // gateway's allowlisted /hub proxy; development reads the same sources.
    {
        context: ['/hub/**'],
        target: "https://api.bitcoinuniverse.io",
        pathRewrite: { "^/hub": "" },
        secure: true,
        changeOrigin: true,
    },
    {
        // Alkane icons: read through the production gateway's own allowlisted
        // /hub-ext/idclub route, so development names no outside origin.
        context: ['/hub-ext/idclub/**'],
        target: "https://explorer.bitcoinuniverse.io",
        secure: true,
        changeOrigin: true,
    },
    {
        context: ['/hub-site/**'],
        target: "https://bitcoinuniverse.io",
        pathRewrite: { "^/hub-site": "" },
        secure: true,
        changeOrigin: true,
    },
    {
        context: ['*',
        '/api/**', '!/api/v1/ws',
        '!/liquid', '!/liquid/**', '!/liquid/',
        '!/liquidtestnet', '!/liquidtestnet/**', '!/liquidtestnet/',
        '/testnet/api/**', '/signet/api/**', '/testnet4/api/**', '/regtest/api/**'
        ],
        target: "https://explorer.bitcoinuniverse.io",
        ws: true,
        secure: false,
        changeOrigin: true
    },
    {
        context: ['/api/v1/ws'],
        target: "https://explorer.bitcoinuniverse.io",
        ws: true,
        secure: false,
        changeOrigin: true,
    },
    {
        context: ['/api/liquid**', '/liquid/api/**'],
        target: "https://liquid.network",
        pathRewrite: {
            "^/api/liquid/": "/liquid/api"
        },
        ws: true,
        secure: false,
        changeOrigin: true
    },
    {
        context: ['/api/liquidtestnet**', '/liquidtestnet/api/**'],
        target: "https://liquid.network",
        ws: true,
        secure: false,
        changeOrigin: true
    },
    {
      context: ['/resources/mining-pools/**'],
      target: "https://explorer.bitcoinuniverse.io",
      secure: false,
      changeOrigin: true
  }
];

if (configContent && configContent.BASE_MODULE == "liquid") {
    PROXY_CONFIG.push({
        context: [
            '/resources/assets.json', '/resources/assets.minimal.json',
            '/resources/assets-testnet.json', '/resources/assets-testnet.minimal.json'],
        target: "https://liquid.network",
        secure: false,
        changeOrigin: true,
    });
} else {
    PROXY_CONFIG.push({
        context: ['/resources/assets.json', '/resources/assets.minimal.json', '/resources/worldmap.json'],
        target: "https://explorer.bitcoinuniverse.io",
        secure: false,
        changeOrigin: true,
    });
}

module.exports = PROXY_CONFIG;
