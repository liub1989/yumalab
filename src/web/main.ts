import './style.css'
import { icon } from './ui.js'
import { lab, resizeLab } from './lab.js'
const loadFrontier = () => import('./frontier-view.js')
const loadSnapshot = async () => {
  const module = await import('./snapshot-view.js')
  await module.loadSnapshots()
  return module
}
const loadCI = () => import('./ci-view.js')
const tabs = [
  ['lab', 'Adversarial Lab', 'Lab'],
  ['frontier', 'Safety Frontier', 'Frontier'],
  ['snapshot', 'Metagraph Snapshot Audit', 'Snapshot Audit'],
  ['ci', 'CI Policy & Math', 'CI & Math'],
]
const app = document.getElementById('app')!
app.innerHTML = `<header class="topbar"><a class="brand" href="#lab" aria-label="YumaLab home"><img src="./yuma.svg" width="32" height="32" alt="">YumaLab</a><span class="engine">Yuma2 / Yuma3 Liquid Alpha</span><nav aria-label="Workbench">${tabs
  .map(
    ([id, label, compact]) =>
      `<a href="#${id}" data-tab="${id}" aria-label="${label}">${icon(id)}<span class="nav-full">${label}</span><span class="nav-compact">${compact}</span></a>`,
  )
  .join(
    '',
  )}</nav><a class="github" href="https://github.com/liub1989/yumalab" target="_blank" rel="noreferrer">${icon('github', 17)}<span>GitHub</span>${icon('external', 13)}</a></header><div id="view"></div>`
const root = document.getElementById('view')!
let generation = 0
async function route() {
  const active = ++generation
  const hash = location.hash.slice(1),
    tab = tabs.some((t) => t[0] === hash) ? hash : 'lab'
  document.querySelectorAll<HTMLElement>('[data-tab]').forEach((a) => {
    if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page')
    else a.removeAttribute('aria-current')
  })
  root.oninput = null
  root.onchange = null
  root.onclick = null
  if (tab === 'lab') lab(root)
  else {
    try {
      const render =
        tab === 'frontier'
          ? (await loadFrontier()).frontierView
          : tab === 'snapshot'
            ? (await loadSnapshot()).snapshotView
            : (await loadCI()).ciView
      if (active !== generation) return
      root.replaceChildren()
      render(root)
    } catch {
      if (active !== generation) return
      root.innerHTML =
        '<main class="workbench"><p role="alert">The local workbench assets could not be loaded. <button>Retry</button></p></main>'
      root.querySelector('button')!.onclick = route
    }
  }
  document.title = tabs.find((t) => t[0] === tab)![1] + ' · YumaLab'
  window.scrollTo(0, 0)
}
window.addEventListener('hashchange', route)
window.addEventListener('resize', resizeLab)
void route()
// Warm optional views and both bundled captures after the initial lab render.
// Subsequent tab changes and uploads can run with the browser offline.
void Promise.allSettled([loadFrontier(), loadSnapshot(), loadCI()])
