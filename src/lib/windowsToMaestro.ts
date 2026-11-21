/**
 * Transforme les fenêtres d’histoire en plans Maestro (Début / Action / Fin),
 * sans inventer de personnage, de lieu ou de réplique.
 */
import type { MaestroH3Scene, MaestroH3Spec, MaestroH3Character } from './maestroH3Prompt';
import type { StoryPlan, StoryWindow, StoryBeat } from './storyToWindows';

const clean = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

function actionFromBeats(beats: StoryBeat[]): string {
  return beats
    .map((b) => ('action' in b ? clean(b.action) : ''))
    .filter(Boolean)
    .join(' ');
}

function dialogueFromBeats(beats: StoryBeat[]): { line: string; speaker: string } {
  const lines: string[] = [];
  let speaker = '';
  for (const b of beats) {
    if (!('dialogue' in b)) continue;
    const line = clean(b.dialogue);
    if (!line) continue;
    if (!speaker) speaker = clean(b.speaker);
    lines.push(line);
  }
  return { line: lines.join(' '), speaker };
}

export function windowToMaestroScene(w: StoryWindow, index: number, prevEnd = ''): MaestroH3Scene {
  const talks = dialogueFromBeats(w.beats || []);
  const action = actionFromBeats(w.beats || []) || clean(w.scene);
  const start = prevEnd || clean(w.continuity);
  const end = clean(w.ending);
  return {
    place: clean(w.setting),
    setDetails: clean(w.setting),
    name: (w.characters || []).map(clean).filter(Boolean)[0] || '',
    action,
    startState: start,
    transition: clean(w.transitionNote),
    endState: end,
    dialogue: talks.line,
    dialogueTone: '',
    shotType: '',
    physicalState: '',
  };
}

export function windowsToMaestroSpec(plan: StoryPlan): MaestroH3Spec {
  const windows = Array.isArray(plan?.windows) ? plan.windows : [];
  const scenes: MaestroH3Scene[] = [];
  let prevEnd = '';
  windows.forEach((w, i) => {
    const scene = windowToMaestroScene(w, i, prevEnd);
    if (i === windows.length - 1) scene.finalAction = scene.action;
    scenes.push(scene);
    prevEnd = clean(scene.endState);
  });
  const characters: MaestroH3Character[] = [];
  for (const c of plan.characters || []) {
    const name = clean(c?.name);
    if (!name) continue;
    characters.push({ name, speciesType: '', hairFace: clean(c?.appearance), outfit: '', expression: '' });
  }
  return {
    genreArtStyle: clean(plan.style),
    mainLocation: windows[0] ? clean(windows[0].setting) : '',
    characters,
    scenes,
  };
}

export function totalWindowsSeconds(plan: StoryPlan): number {
  const sums = (plan.windows || []).reduce((n, w) => n + (Number(w.durationSec) || 0), 0);
  return sums;
}
