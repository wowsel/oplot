/**
 * What the player is shown when the game breaks: a plain notice over everything, with a button
 * that loads the page anew. It is built by hand and carries its own styles: whatever broke may be
 * the very thing that draws the panels.
 */
import { UI } from '../ui/strings';

const ID = 'oplot-failure';

export function showFailure(title: string, note: string, error?: unknown): void {
  if (error !== undefined) console.error('Оплот:', error);
  if (document.getElementById(ID)) return;
  const veil = document.createElement('div');
  veil.id = ID;
  veil.setAttribute('role', 'alertdialog');
  veil.setAttribute('data-testid', 'failure');
  veil.style.cssText = 'position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;'
    + 'padding:16px;background:rgba(14,10,8,0.78);font-family:"Trebuchet MS","Segoe UI",system-ui,Arial,sans-serif;';
  const panel = document.createElement('div');
  panel.style.cssText = 'max-width:440px;padding:22px 26px;border-radius:16px;border:3px solid #1c120b;text-align:center;'
    + 'background:linear-gradient(#f3e4c1,#e3cf9f);color:#3a2a1c;box-shadow:0 0 0 2px #dea126,0 0 0 4px #1c120b,0 18px 40px rgba(0,0,0,0.6);';
  const h = document.createElement('h2');
  h.textContent = title;
  h.style.cssText = 'margin:0 0 8px;font:700 26px/1.15 Georgia,"Times New Roman",serif;color:#8f2417;';
  const p = document.createElement('p');
  p.textContent = note;
  p.style.cssText = 'margin:0 0 16px;font-size:16px;line-height:1.4;';
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = UI.reload;
  button.setAttribute('data-testid', 'reload');
  button.style.cssText = 'min-height:48px;min-width:200px;padding:8px 18px;border-radius:12px;border:2px solid #7a5310;cursor:pointer;'
    + 'background:linear-gradient(#ffe489,#ffcf4a 45%,#dea126);color:#3a2408;font:800 17px/1 inherit;box-shadow:0 3px 0 #7a5310;';
  button.addEventListener('click', () => window.location.reload());
  panel.append(h, p, button);
  veil.append(panel);
  document.body.append(veil);
  button.focus();
}

export const FAILED_TO_START = UI.failedToStart;
export const FAILED_IN_BATTLE = UI.failedInBattle;
