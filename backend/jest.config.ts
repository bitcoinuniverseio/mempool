import type { Config } from '@jest/types';

const config: Config.InitialOptions = {
  preset: 'ts-jest',
  // Each file is only translated here. `npm run test:types` checks the types of
  // all files once, and `test` and `test:ci` run it first.
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: 'tsconfig.test.json' }],
  },
  moduleNameMapper: {
    '^typescript$': '<rootDir>/test-support/typescript.js',
  },
  testEnvironment: 'node',
  verbose: true,
  automock: false,
  // Loaded runners take several times longer on the filesystem and socket suites.
  testTimeout: 30_000,
  // Measuring coverage makes a run take more than three times the processor time,
  // and CI keeps no report. `npm test` measures it and holds the threshold.
  collectCoverage: false,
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
