import { parse } from '@babel/parser';
import type { Node } from '@babel/types';
import type { WebProjectFile } from '../components/webStudio/webStudioTypes';

import { EXPORT_ONLY_DIR_RE, PREVIEW_SPECIFIERS } from './appBuilder/registry';

/** Imports externes résolus par le mini-bundler : registre unique du créateur d'applis. */
const supported = PREVIEW_SPECIFIERS;
function visit(node: Node, fn: (node: Node) => void): void {
  fn(node);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) for (const child of value) {
      if (child && typeof child === 'object' && typeof child.type === 'string') visit(child, fn);
    }
    else if (value && typeof value === 'object' && 'type' in value && typeof value.type === 'string') visit(value as Node, fn);
  }
}
function bindingNames(node: Node | null | undefined): string[] {
  if (!node) return [];
  if (node.type === 'Identifier') return [node.name];
  if (node.type === 'ObjectPattern') return node.properties.flatMap(p => p.type === 'RestElement' ? bindingNames(p.argument) : bindingNames(p.value));
  if (node.type === 'ArrayPattern') return node.elements.flatMap(bindingNames);
  if (node.type === 'AssignmentPattern') return bindingNames(node.left);
  if (node.type === 'RestElement') return bindingNames(node.argument);
  return [];
}
export function validateWebSources(files: WebProjectFile[]): string[] {
  const errors: string[] = [];
  const modules = new Map<string, ReturnType<typeof parse>>();
  for (const file of files.filter(f => /\.[cm]?[jt]sx?$/.test(f.path) && !EXPORT_ONLY_DIR_RE.test(f.path) &&
    !/(^|\/)(?:vite|tailwind|postcss|babel|next|jest|playwright|webpack|rollup|eslint)\.config[^/]*$/.test(f.path) &&
    !/\.d\.ts$|\.(?:test|spec)\.[jt]sx?$|(^|\/)(?:tests?|__tests__|node_modules)\//.test(f.path))) {
    try { modules.set(file.path, parse(file.content, {sourceType:'unambiguous', plugins:['jsx', ...(/\.tsx?$/.test(file.path) ? ['typescript' as const] : [])]})); }
    catch (e) { errors.push(`${file.path} : syntaxe invalide (${e instanceof Error ? e.message : 'analyse impossible'})`); }
  }
  const exported = new Map<string, Set<string>>();
  for (const [path, ast] of modules) {
    const names = new Set<string>();
    for (const n of ast.program.body) {
      if (n.type === 'ExportDefaultDeclaration') names.add('default');
      if (n.type === 'ExportNamedDeclaration') {
        for (const s of n.specifiers) names.add(s.exported.type === 'Identifier' ? s.exported.name : s.exported.value);
        const d = n.declaration;
        if (d?.type === 'VariableDeclaration') for (const v of d.declarations) bindingNames(v.id).forEach(x=>names.add(x));
        else if (d && 'id' in d && d.id?.type === 'Identifier') names.add(d.id.name);
      }
    }
    exported.set(path,names);
  }
  for (const [path,ast] of modules) {
    const bindings = new Set(['React']);
    visit(ast, n => {
      if (n.type === 'ImportDeclaration') n.specifiers.forEach(s=>bindings.add(s.local.name));
      if (n.type === 'VariableDeclarator') bindingNames(n.id).forEach(x=>bindings.add(x));
      if (n.type === 'FunctionDeclaration' || n.type === 'ClassDeclaration') { if(n.id) bindings.add(n.id.name); }
      if (n.type === 'ArrowFunctionExpression' || n.type === 'FunctionExpression' || n.type === 'FunctionDeclaration') n.params.flatMap(bindingNames).forEach(x=>bindings.add(x));
    });
    visit(ast, n => {
      if (n.type === 'JSXOpeningElement') {
        let name = n.name;
        while(name.type === 'JSXMemberExpression') name = name.object;
        if (name.type === 'JSXIdentifier' && /^[A-Z]/.test(name.name) && !bindings.has(name.name)) errors.push(`${path} : composant JSX introuvable « ${name.name} ».`);
      }
      if (n.type !== 'ImportDeclaration' || n.importKind === 'type') return;
      const spec = n.source.value;
      if (/\.(css|json|png|jpe?g|svg|webp|gif|woff2?|ttf|mp4|webm)(\?|$)/i.test(spec)) return;
      if (!spec.startsWith('.') && !spec.startsWith('/')) {
        if (!supported.has(spec)) errors.push(`${path} : dépendance non prise en charge dans l’aperçu « ${spec} ».`);
        return;
      }
      const parts = (spec.startsWith('/') ? spec : path.replace(/[^/]*$/, '') + spec).split('/');
      const stack: string[] = [];
      for(const p of parts) if(p==='..') stack.pop(); else if(p && p!=='.') stack.push(p);
      const root=stack.join('/');
      const target=[root,...['.tsx','.jsx','.ts','.js','/index.tsx','/index.jsx','/index.ts','/index.js'].map(x=>root+x)].find(x=>modules.has(x));
      if(!target) { errors.push(`${path} : import introuvable « ${spec} ».`); return; }
      for(const s of n.specifiers) {
        if(s.type==='ImportNamespaceSpecifier' || ('importKind' in s && s.importKind==='type')) continue;
        const name=s.type==='ImportDefaultSpecifier'?'default':s.imported.type==='Identifier'?s.imported.name:s.imported.value;
        if(!exported.get(target)?.has(name) && !modules.get(target)?.program.body.some(x=>x.type==='ExportAllDeclaration')) errors.push(`${path} : export « ${name} » absent de ${target}.`);
      }
    });
  }
  return [...new Set(errors)];
}
