/**
 * Axiom - Jest Configuration
 *
 * TypeScript test configuration for:
 * - Compliance tests (tax-engine, gst-reconciler, brsr, pillar-two)
 * - Security tests (consent, penetration)
 * - Integration tests (aa-gateway)
 */

import type { Config } from 'jest';

const config: Config = {
  // Use ts-jest for TypeScript transformation
  preset: 'ts-jest',
  testEnvironment: 'node',

  // Root directories for test discovery
  roots: ['<rootDir>'],

  // Test file patterns
  testMatch: [
    '<rootDir>/compliance/**/*.test.ts',
    '<rootDir>/security/**/*.test.ts',
    '<rootDir>/integration/**/*.test.ts',
  ],

  // Module file extensions
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json'],

  // TypeScript transformation
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        tsconfig: {
          target: 'ES2022',
          module: 'commonjs',
          lib: ['ES2022'],
          strict: true,
          esModuleInterop: true,
          resolveJsonModule: true,
          declaration: false,
          outDir: './dist',
          baseUrl: '.',
          paths: {
            '@axiom/*': ['../src/*'],
          },
        },
      },
    ],
  },

  // Module name mapping (match paths in tsconfig)
  moduleNameMapper: {
    '^@axiom/(.*)$': '<rootDir>/../src/$1',
  },

  // Coverage configuration
  collectCoverage: true,
  coverageDirectory: '<rootDir>/../coverage',
  coverageReporters: ['text', 'text-summary', 'lcov', 'json-summary'],
  coveragePathIgnorePatterns: [
    '/node_modules/',
    '/dist/',
    '/__mocks__/',
  ],

  // Coverage thresholds per category
  coverageThreshold: {
    global: {
      branches: 70,
      functions: 80,
      lines: 80,
      statements: 80,
    },
    // Stricter thresholds for compliance-critical modules
    './compliance/': {
      branches: 85,
      functions: 90,
      lines: 90,
      statements: 90,
    },
    // Security tests should have high coverage
    './security/': {
      branches: 80,
      functions: 85,
      lines: 85,
      statements: 85,
    },
  },

  // Test timeouts
  testTimeout: 30000, // 30 seconds default

  // Parallel execution
  maxWorkers: '50%',

  // Verbose output for CI
  verbose: true,

  // Setup files
  // setupFilesAfterFramework: ['<rootDir>/setup.ts'],

  // Test result processors
  reporters: [
    'default',
    [
      'jest-junit',
      {
        outputDirectory: '<rootDir>/../reports',
        outputName: 'test-results.xml',
        classNameTemplate: '{classname}',
        titleTemplate: '{title}',
        ancestorSeparator: ' > ',
        suiteNameTemplate: '{filepath}',
      },
    ],
  ],

  // Global settings
  globals: {
    __AXIOM_ENV__: 'test',
    __AXIOM_VERSION__: '1.0.0',
  },

  // Watch mode plugins
  watchPlugins: [
    'jest-watch-typeahead/filename',
    'jest-watch-typeahead/testname',
  ],

  // Projects for running different test suites independently
  projects: [
    {
      displayName: 'compliance',
      testMatch: ['<rootDir>/compliance/**/*.test.ts'],
      transform: {
        '^.+\\.tsx?$': 'ts-jest',
      },
    },
    {
      displayName: 'security',
      testMatch: ['<rootDir>/security/**/*.test.ts'],
      transform: {
        '^.+\\.tsx?$': 'ts-jest',
      },
    },
    {
      displayName: 'integration',
      testMatch: ['<rootDir>/integration/**/*.test.ts'],
      transform: {
        '^.+\\.tsx?$': 'ts-jest',
      },
      testTimeout: 60000, // Integration tests get longer timeout
    },
  ],
};

export default config;
