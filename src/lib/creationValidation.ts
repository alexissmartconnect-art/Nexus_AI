import type { WebProjectFile } from '../components/webStudio/webStudioTypes';

export function isExportableReactProject(files: WebProjectFile[]): boolean {
  return files.some(f => f.path === 'package.json' && f.content.trim()) &&
    files.some(f => /(^|\/)(App|main|index)\.(tsx|jsx|ts|js)$/.test(f.path) && f.content.trim());
}
