// Exercise production IPC and rendering against captured Eastmoney responses, or check real providers with --live.
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const root = path.resolve(__dirname, '..')
const output = path.join(root, 'outputs', 'qa')
fs.mkdirSync(output, { recursive: true })
const profile = fs.mkdtempSync(path.join(output, 'boards-profile-'))
app.setPath('userData', profile)
const base = process.argv.includes('--packaged') ? path.join(root, 'release/win-unpacked/resources/app.asar') : root
const market = require(path.join(base, 'dist-electron/market.js'))
async function live() {
  await app.whenReady()
  const boards = require(path.join(base, 'dist-electron/boards.js'))
  const get = market.getJson
  let complete = true
  for (const code of ['BK0710', 'BK0477']) {
    let rows = 0, pages = 0
    market.getJson = async (url, timeout) => {
      const u = new URL(url)
      const label = [code, u.hostname, u.searchParams.get('pn')]
      try {
        const json = await get(url, timeout)
        const page = boards.page(json)
        rows += page.rows.length
        pages++
        console.log(...label, 'total', page.total, 'rows', page.rows.length)
        return json
      } catch (error) {
        console.log(...label, error.message.match(/HTTP \d+|ERR_\w+/)?.[0] ?? 'request failed')
        throw error
      }
    }
    try {
      const { items, total, delayed } = await boards.boardMembers(code)
      console.log(code, { pages, rows, unique: items.length, total, delayed })
      assert.equal(items.length, total)
      assert(code === 'BK0710' ? total > 100 : total <= 100)
    } catch (error) {
      console.error(code, error.message)
      complete = false
    }
  }
  app.exit(complete ? 0 : 1)
}
if (process.argv.includes('--live')) {
  live().catch(error => { console.error(error); app.exit(1) })
  return
}
const cards = require('../electron/fixtures/boards.json')
const members = require('../electron/fixtures/members.json')
let memberRequests = 0, membersFailed = true, failed = true, requests = 0
market.getJson = async url => {
  requests++
  if (url.includes('fs=m:90+t:')) return { rc: 0, data: { total: 1, diff: [cards.data.diff[url.includes('t:3') ? 1 : 0]] } }
  if (url.includes('fs=b:BK0477')) {
    memberRequests++
    if (membersFailed) throw Error('HTTP 429')
    return members
  }
  if (url.includes('secids=90.BK0477') && !failed) return cards
  throw Error('offline')
}
market.fetchQuotes = async items => items.map(v => ({ ...v, price: 12345.67, changePercent: -1.23, updatedAt: new Date().toISOString(), status: 'live' }))
market.fetchDetail = async () => { throw Error('offline') }
require(path.join(base, 'dist-electron/main.js'))
const sleep = n => new Promise(resolve => setTimeout(resolve, n))
async function run() {
  await app.whenReady()
  let win
  while (!(win = BrowserWindow.getAllWindows()[0]) || win.webContents.isLoadingMainFrame()) await sleep(50)
  const js = code => win.webContents.executeJavaScript(code, true)
  const wait = async code => {
    for (let i=0; i<130; i++) { if (await js(code)) return; await sleep(50) }
    throw Error('Timeout ' + code + '\n' + await js('document.body.innerText'))
  }
  const click = selector => js(`document.querySelector('${selector}').click()`)
  const file = () => JSON.parse(fs.readFileSync(path.join(profile, 'market-float-settings.json')))
  await wait("!!document.querySelector('.decoy-actions')")
  assert.equal(requests, 0)
  win.setSize(360,420)
  await js('window.marketFloat.setDecoy(false)')
  await wait("!!document.querySelector('.tool-actions .add')")
  await click('.tool-actions .add')
  await click('.search-tabs button:last-child')
  await wait("document.querySelectorAll('.board-result').length === 2")
  await js(`(() => {const e=document.querySelector('.searchbox input')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'酿酒')
    e.dispatchEvent(new Event('input',{bubbles:true}))})()`)
  await wait("document.querySelectorAll('.board-result').length === 1")
  await click('.board-result')
  await wait("!!document.querySelector('.board-row .retry')")
  assert(!await js("document.querySelector('.board-row').innerText.includes('%')"))
  failed = false
  await click('.board-row .retry')
  await wait("document.querySelector('.board-row').innerText.includes('尼雅')")
  assert.equal(file().boards[0].code,'BK0477')
  console.log('PASS board search, add, failure without fake values, retry and disk save')
  const escape = () => js("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,key:'Escape'}))")
  await js("document.querySelector('.watchlist').style.maxHeight='95px';document.querySelector('.watchlist').scrollTop=50")
  const scroll = await js("document.querySelector('.watchlist').scrollTop")
  assert(scroll > 0)
  await click('.board-toggle')
  await wait("document.activeElement.matches('.board-detail header button')")
  assert(await js("!document.querySelector('.watchlist').checkVisibility() && !document.querySelector('.board-row').checkVisibility()"))
  assert(await js("['酿酒概念','主力净流入','涨 ','跌 ','%'].every(t=>document.querySelector('.board-detail').innerText.includes(t))"))
  await wait("document.querySelector('.board-detail .retry')?.innerText.includes('接口限流')")
  membersFailed = false
  await click('.board-detail .retry')
  await wait("document.querySelectorAll('.member').length === 38")
  console.log('PASS isolated detail page, rate limit reason and retry')
  const changes = await js("Array.from(document.querySelectorAll('.member span:nth-child(2) b'),e=>parseFloat(e.textContent))")
  assert.equal(changes.length,38)
  assert.deepEqual(changes,[...changes].sort((a,b)=>b-a))
  await wait("innerWidth===360 && innerHeight===420")
  assert(await js(`(() => {const e=document.querySelector('.board-members');return e.scrollHeight>e.clientHeight &&
    e.scrollWidth<=e.clientWidth && document.querySelector('.board-detail').getBoundingClientRect().bottom<=innerHeight+1})()`))
  await sleep(200)
  fs.writeFileSync(path.join(output,'boards.png'),(await win.webContents.capturePage()).toPNG())
  console.log('PASS all 38 members sorted and scrollable at 360x420')
  await click('.member button')
  await wait("window.marketFloat.loadState().then(s=>s.watchlist.some(x=>x.code==='600084'))")
  await click('.board-detail header button')
  await wait("document.activeElement.matches('.board-toggle') && !document.querySelector('.board-detail')")
  assert.equal(await js("document.querySelector('.watchlist').scrollTop"),scroll)
  // Accelerate polling in the renderer so a leaked timer also fires during the checks.
  await js(`window.realTimeout = window.setTimeout
    window.setTimeout = (fn, ms, ...args) => window.realTimeout(fn, [20000,180000].includes(ms) ? 100 : ms, ...args)
    void 0`)
  await click('.board-toggle')
  await wait("!!document.querySelector('.member')")
  await escape()
  await wait("document.activeElement.matches('.board-toggle') && !document.querySelector('.board-detail')")
  assert.equal(await js("document.querySelector('.watchlist').scrollTop"),scroll)
  const before = memberRequests
  await click('.board-toggle')
  await wait("!!document.querySelector('.member')")
  await sleep(350)
  assert(memberRequests >= before + 2)
  const stopped = async () => {
    const count = memberRequests
    await sleep(350)
    assert.equal(memberRequests, count)
  }
  win.hide()
  await wait("document.hidden && !document.querySelector('.member')")
  await stopped()
  win.show()
  await wait("!!document.querySelector('.member')")
  await js("window.marketFloat.setDecoy(true)")
  await wait("!!document.querySelector('.decoy-actions')")
  await stopped()
  await js("window.marketFloat.setDecoy(false)")
  await wait("!!document.querySelector('.member')")
  await escape()
  await wait("!document.querySelector('.board-detail')")
  await stopped()
  await js('window.setTimeout = window.realTimeout; void 0')
  console.log('PASS back, Esc, scroll and focus restoration, polling stops on hide, decoy and exit')
  await click('.board-toggle')
  await wait("!!document.querySelector('.member')")
  await click('.member button:last-child')
  await wait("document.activeElement.matches('.position-form input')")
  assert.equal(file().watchlist.filter(x=>x.code==='600084').length,1)
  await wait("!document.querySelector('.member')")
  console.log('PASS add stock, focus position editor without duplicates')
  await click('[title="暂停刷新"]')
  await wait("document.querySelector('.board-row').innerText.includes('已暂停')")
  const paused = requests
  await js("document.body.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,key:'F5'}))")
  await sleep(100)
  assert.equal(requests,paused)
  await click('[title="继续刷新"]')
  await wait("document.querySelector('.board-row').innerText.includes('尼雅')")
  await js("document.body.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,key:'k',ctrlKey:true}))")
  await wait("!!document.querySelector('.searchbox')")
  await js("window.marketFloat.setDecoy(true)")
  await wait("!!document.querySelector('.decoy-actions')")
  assert(!await js("document.body.innerText.includes('酿酒')"))
  console.log('PASS pause, resume, Ctrl+K and decoy isolation')
  win.webContents.reload()
  await wait("!!document.querySelector('.decoy-actions')")
  await js('window.marketFloat.setDecoy(false)')
  await wait("!!document.querySelector('.board-toggle')")
  await click('[title="移除酿酒概念"]')
  await wait("window.marketFloat.loadState().then(s=>!s.boards.length)")
  assert.equal(file().boards.length,0)
  console.log('PASS reload and delete')
  app.exit(0)
}
setTimeout(()=>app.exit(1),45000)
run().catch(e=>{ console.error(e); app.exit(1) })
