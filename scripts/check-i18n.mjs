import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const root = process.cwd();
const sourceRoot = path.join(root, 'src');
const providerPath = path.join(sourceRoot, 'providers', 'LanguageProvider.tsx');
const provider = ts.createSourceFile(
  providerPath,
  fs.readFileSync(providerPath, 'utf8'),
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);

function propertyName(node) {
  if (ts.isIdentifier(node) || ts.isStringLiteral(node) || ts.isNumericLiteral(node)) return node.text;
  return undefined;
}

function readTranslationKeys() {
  let translations;
  for (const statement of provider.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (propertyName(declaration.name) === 'translations' && declaration.initializer && ts.isObjectLiteralExpression(declaration.initializer)) {
        translations = declaration.initializer;
      }
    }
  }

  if (!translations) throw new Error('Could not find the translations object in LanguageProvider.tsx.');

  const locales = new Map();
  for (const locale of translations.properties) {
    if (!ts.isPropertyAssignment(locale) || !ts.isObjectLiteralExpression(locale.initializer)) continue;
    const localeName = propertyName(locale.name);
    const keys = new Set();
    for (const entry of locale.initializer.properties) {
      if (ts.isPropertyAssignment(entry)) {
        const key = propertyName(entry.name);
        if (key) keys.add(key);
      }
    }
    if (localeName) locales.set(localeName, keys);
  }
  return locales;
}

function sourceFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(fullPath);
    return /\.(ts|tsx)$/.test(entry.name) ? [fullPath] : [];
  });
}

function collectTranslationCalls(sourceFile) {
  const calls = [];
  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 't' &&
      node.arguments.length > 0 &&
      (ts.isStringLiteral(node.arguments[0]) || ts.isNoSubstitutionTemplateLiteral(node.arguments[0]))
    ) {
      const position = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
      calls.push({ key: node.arguments[0].text, line: position.line + 1 });
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return calls;
}

const locales = readTranslationKeys();
const expectedLocales = ['vi', 'en'];
const errors = [];
for (const locale of expectedLocales) {
  if (!locales.has(locale)) errors.push(`Missing "${locale}" translation dictionary.`);
}

if (locales.has('vi') && locales.has('en')) {
  const viOnly = [...locales.get('vi')].filter(key => !locales.get('en').has(key));
  const enOnly = [...locales.get('en')].filter(key => !locales.get('vi').has(key));
  for (const key of viOnly) errors.push(`Missing English translation for key "${key}".`);
  for (const key of enOnly) errors.push(`Missing Vietnamese translation for key "${key}".`);

  for (const filePath of sourceFiles(sourceRoot)) {
    const sourceFile = ts.createSourceFile(
      filePath,
      fs.readFileSync(filePath, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      filePath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    const relativePath = path.relative(root, filePath);
    for (const call of collectTranslationCalls(sourceFile)) {
      for (const locale of expectedLocales) {
        if (locales.get(locale)?.has(call.key)) continue;
        errors.push(`${relativePath}:${call.line}: missing "${call.key}" in ${locale}.`);
      }
    }
  }
}

if (errors.length > 0) {
  console.error(`i18n check failed with ${errors.length} issue(s):`);
  for (const error of errors) console.error(`- ${error}`);
  process.exitCode = 1;
} else {
  console.log(`i18n check passed: ${locales.get('vi').size} keys are present in both VN and EN.`);
}
