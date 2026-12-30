const OWN_SERVER = 'Ask through src/model: only its server.ts knows our server.';

// Pages for what only our own server has. An application that shows the others doesn't load them.
const OF_OUR_SERVER = [
  'src/components/{AiSettings,AuthGuard,ConvertToUml,Login,Navbar,ProjectProblems}.tsx',
  'src/pages/{CreateDictionaryPage,Profile,ReverseEngineerPage}.tsx',
];

/** Imported, exported again or loaded later. */
const from = (path, message) => ['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration', 'ImportExpression'].map((kind) => ({ selector: `${kind}[source.value=${path}]`, message }));
// `src/diagram/` is the package in `packages/diagram/`: only it knows the library that draws, and it knows nothing of the app.
const ONLY_IN_THE_PACKAGE = [
  ...from('/^cytoscape/', 'Draw with <Diagram> of src/diagram: only src/diagram/engine knows Cytoscape.'),
  ...from('/\\u002fdiagram\\u002f(?!uml$)/', 'Import from src/diagram itself, as from the package.'),
];
const OUT_OF_THE_PACKAGE = from('/^\\.\\.\\u002f\\.\\.|^(?!\\.|react$|cytoscape)/', 'The diagram package knows nothing of the app, and needs only React and Cytoscape.');

module.exports = {
  parser: '@typescript-eslint/parser',
  parserOptions: {
    ecmaVersion: 2020,
    sourceType: 'module',
  },
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
    'plugin:react-hooks/recommended',
  ],
  plugins: ['@typescript-eslint', 'react-refresh'],
  env: {
    browser: true,
    es2020: true,
  },
  rules: {
    // High-signal errors kept as errors
    'no-debugger': 'error',
    // The app may have an address of its own inside a host.
    'no-restricted-imports': ['error', { paths: [
      { name: 'react-router-dom', message: 'Import from src/navigation.' },
      { name: 'react-markdown', message: 'Use components/ui/Markdown, which asks no other site for pictures.' },
    ] }],
    // The rule of the TypeScript plugin allows importing types.
    '@typescript-eslint/no-restricted-imports': ['error', {
      paths: [{ name: 'axios', allowTypeImports: true, message: OWN_SERVER }],
      patterns: [{ group: ['**/services/api', '**/services/httpClient', '**/services/ownServer'], allowTypeImports: true, message: OWN_SERVER }],
    }],
    // Neither of the other two looks at what is loaded later, or can say this for some files only.
    'no-restricted-syntax': ['error', ...ONLY_IN_THE_PACKAGE],
    'react-hooks/rules-of-hooks': 'error',

    // Downgrade or silence noisy rules for a never-linted codebase
    'react-hooks/exhaustive-deps': 'warn',
    '@typescript-eslint/no-explicit-any': 'warn',
    '@typescript-eslint/no-unused-vars': ['warn', {
      argsIgnorePattern: '^_',
      varsIgnorePattern: '^_',
    }],
    '@typescript-eslint/no-non-null-assertion': 'off',
    '@typescript-eslint/ban-ts-comment': 'off',
    'no-console': 'off',

    // react-refresh is informational only in this first-pass config
    'react-refresh/only-export-components': 'off',

    // Override eslint:recommended rules that are too strict for this codebase:
    // `no-undef` is redundant with TypeScript's own checking.
    'no-undef': 'off',
    // `no-unused-vars` is superseded by @typescript-eslint/no-unused-vars.
    'no-unused-vars': 'off',
    // `no-constant-condition` fires on intentional streaming loops (while(true)).
    'no-constant-condition': 'off',
    // `prefer-const` is stylistic; keep as warn so it's visible but not blocking.
    'prefer-const': 'warn',
  },
  overrides: [
    {
      files: [
        'src/services/**', 'src/model/server.ts', '**/__tests__/**', '**/*.test.*', 'src/test/**',
        // What a host doesn't load talks to our server itself.
        'src/plugins/{ai-assistance,auth,git,remote-fs,reverse-engineer}/**',
        'src/plugins/{data-dictionary,search}/services/**',
        ...OF_OUR_SERVER,
      ],
      rules: { '@typescript-eslint/no-restricted-imports': 'off' },
    },
    { files: ['src/navigation.tsx', 'src/main.tsx', 'src/components/ui/Markdown.tsx', '**/__tests__/**', '**/*.test.*'], rules: { 'no-restricted-imports': 'off' } },
    { files: ['src/diagram/**'], rules: { 'no-restricted-syntax': ['error', ...OUT_OF_THE_PACKAGE, ...from('/^\\.\\.\\u002f(?!\\.|elk$|types$|shapes$|umlBox$|color$|freeSpot$)/', 'The diagram package knows nothing of the app.')] } },
    { files: ['src/diagram/*'], rules: { 'no-restricted-syntax': ['error', ...OUT_OF_THE_PACKAGE, ...from('/^\\.\\.|^cytoscape/', 'Only engine/ knows Cytoscape, and nothing here knows the app.')] } },
    // ELK is offered by the app, for its licence.
    { files: ['src/main.tsx', '**/__tests__/**', 'src/test/**'], rules: { 'no-restricted-syntax': 'off' } },
  ],
  ignorePatterns: [
    'dist/',
    'node_modules/',
    'e2e/',
    '*.config.*',
    'coverage/',
  ],
};
