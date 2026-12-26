import type { Config } from '@jest/types';

const config: Config.InitialOptions = {
  preset: 'ts-jest',
  // Each file is only translated here. `npm run test:types` checks the types of
  // all files once, and `test` and `test:ci` run it first.
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: 'tsconfig.test.json' }],
  },
  testEnvironment: 'node',
  verbose: true,
  automock: false,
  // Loaded runners take several times longer on the filesystem and socket suites.
  testTimeout: 30_000,
  collectCoverage: true,
  collectCoverageFrom: ['./src/**/**.ts'],
  coverageProvider: 'v8',
  coverageThreshold: {
    global: {
      lines: 1
    }
  },
  setupFiles: [
    './testSetup.ts',
  ],
  testPathIgnorePatterns: [
    '/node_modules/',
    '/__integration_tests__/',
  ],
};
export default config;
