import './style.css'
import { icon } from './ui.js'
import { lab, resizeLab } from './lab.js'
import { snapshotView } from './snapshot-view.js'
import { ciView } from './ci-view.js'
const tabs = [
  ['lab', 'Adversarial Lab'],
  ['snapshot', 'Metagraph Snapshot Audit'],
  ['ci', 'CI Policy & Math'],
]
const app = document.getElementById('app')!
app.innerHTML = `<header class="topbar"><a class="brand" href="#lab" aria-label="YumaLab home"><img src="./yuma.svg" width="32" height="32" alt="">YumaLab</a><span class="engine">Yuma2 / Yuma3 Liquid Alpha</span><nav aria-label="Workbench">${tabs
  .map(
    ([id, label]) =>
      '<a href="#' + id + '" data-tab="' + id + '">' + icon(id) + '<span>' + label + '</span></a>',
  )
  .join(
    '',
  )}</nav><a class="github" href="https://github.com/liub1989/yumalab" target="_blank" rel="noreferrer">${icon('github', 17)}<span>GitHub</span>${icon('external', 13)}</a></header><div id="view"></div>`
const root = document.getElementById('view')!
function route() {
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
  else if (tab === 'snapshot') snapshotView(root)
  else ciView(root)
  document.title = tabs.find((t) => t[0] === tab)![1] + ' · YumaLab'
  window.scrollTo(0, 0)
}
window.addEventListener('hashchange', route)
window.addEventListener('resize', resizeLab)
route()
