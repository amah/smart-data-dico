const OWN_SERVER = 'Ask through src/model: only its server.ts knows our server.';

// Shorter with each step of #239, never longer.
const NOT_MOVED_YET = [
  'src/components/AttributeEditor.tsx',
  'src/components/AttributeFlatTable.tsx',
  'src/components/AttributeList.tsx',
  'src/components/AuthGuard.tsx',
  'src/components/BehaviorDiagram/BehaviorViewer.tsx',
  'src/components/ConvertToUml.tsx',
  'src/components/CytoscapeGraph/CreateEntityModal.tsx',
  'src/components/CytoscapeGraph/CytoscapeGraph.tsx',
  'src/components/CytoscapeGraph/useCytoscapeEdgeCreation.ts',
  'src/components/CytoscapeGraph/useCytoscapeEntityCreation.ts',
  'src/components/CytoscapeGraph/useCytoscapePersistence.ts',
  'src/components/CytoscapeGraph/useFormatPainter.ts',
  'src/components/EntityDetail.tsx',
  'src/components/EntityFlatTable.tsx',
  'src/components/EntityHierarchyView.tsx',
  'src/components/LineageView.tsx',
  'src/components/Login.tsx',
  'src/components/Navbar.tsx',
  'src/components/PackageFlatTable.tsx',
  'src/components/PackageRouter.tsx',
  'src/components/ProjectProblems.tsx',
  'src/components/RelationshipEditor.tsx',
  'src/components/RelationshipList.tsx',
  'src/components/ReviewComments.tsx',
  'src/components/SearchComponent.tsx',
  'src/components/SearchIndexStatus.tsx',
  'src/components/ServiceList.tsx',
  'src/components/SpotlightSearch.tsx',
  'src/components/SystemDiagram/SystemForm.tsx',
  'src/components/SystemDiagram/SystemPanel.tsx',
  'src/components/definition/ElementStereotypes.tsx',
  'src/hooks/useCanEdit.ts',
  'src/pages/AttributeDetailPage.tsx',
  'src/pages/CreateDictionaryPage.tsx',
  'src/pages/DerivedTypesPage.tsx',
  'src/pages/ElementStylesPage.tsx',
  'src/pages/HomePage.tsx',
  'src/pages/ImportExportPage.tsx',
  'src/pages/MetamodelPage.tsx',
  'src/pages/PackageDetailPage.tsx',
  'src/pages/PhysicalDiffPage.tsx',
  'src/pages/Profile.tsx',
  'src/pages/RelationshipDetailPage.tsx',
  'src/pages/ReverseEngineerPage.tsx',
  'src/pages/Settings.tsx',
  'src/plugins/data-dictionary/components/actions/EntityActionsTab.tsx',
  'src/plugins/data-dictionary/components/cases/CaseTreeTable.tsx',
  'src/plugins/data-dictionary/components/cases/caseEntities.ts',
  'src/plugins/data-dictionary/components/events/EntityEventsTab.tsx',
  'src/plugins/data-dictionary/components/rules/RuleEditor.tsx',
  'src/plugins/data-dictionary/components/saga/SagaDiagram.tsx',
  'src/plugins/data-dictionary/components/state-machines/EntityStateMachinesTab.tsx',
  'src/plugins/data-dictionary/slices/actionsSlice.ts',
  'src/plugins/data-dictionary/slices/stateMachinesSlice.ts',
  'src/store/slices/authSlice.ts',
  'src/store/slices/diagramSlice.ts',
  'src/store/slices/dictionarySlice.ts',
  'src/store/slices/entitySlice.ts',
  'src/store/slices/packagesSlice.ts',
  'src/store/slices/servicesSlice.ts',
  'src/store/slices/stereotypesSlice.ts',
];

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
    'no-restricted-imports': ['error', { paths: [{ name: 'react-router-dom', message: 'Import from src/navigation.' }] }],
    // The rule of the TypeScript plugin allows importing types.
    '@typescript-eslint/no-restricted-imports': ['error', {
      paths: [{ name: 'axios', allowTypeImports: true, message: OWN_SERVER }],
      patterns: [{ group: ['**/services/api', '**/services/httpClient'], allowTypeImports: true, message: OWN_SERVER }],
    }],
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
        ...NOT_MOVED_YET,
      ],
      rules: { '@typescript-eslint/no-restricted-imports': 'off' },
    },
    { files: ['src/navigation.tsx', 'src/main.tsx', '**/__tests__/**', '**/*.test.*'], rules: { 'no-restricted-imports': 'off' } },
  ],
  ignorePatterns: [
    'dist/',
    'node_modules/',
    'e2e/',
    '*.config.*',
    'coverage/',
  ],
};
