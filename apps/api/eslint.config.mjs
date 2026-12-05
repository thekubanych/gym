import base from '@club/config/eslint/base';

export default [
  ...base,
  {
    // Nest resolves constructor dependencies through emitted type metadata,
    // so injected classes must be value imports, not `import type`.
    rules: { '@typescript-eslint/consistent-type-imports': 'off' },
  },
];
