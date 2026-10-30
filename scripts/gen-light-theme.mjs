#!/usr/bin/env node
// Régénère src/styles/light-theme.generated.css (à relancer après ajout de classes sombres).
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { collectTokens, renderCss, GENERATED_CSS } from './light-theme-lib.mjs';
const root = process.cwd();
const css = renderCss(collectTokens(root));
writeFileSync(join(root, GENERATED_CSS), css);
console.log(`[theme] ${GENERATED_CSS} : ${css.split('\n').length - 3} règles`);
