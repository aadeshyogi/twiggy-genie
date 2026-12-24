import ts from "typescript-eslint";
export default [
  { ignores: ["**/dist/**", ".local/**"] },
  ...ts.configs.recommended,
];
