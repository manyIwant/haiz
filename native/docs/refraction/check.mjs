// Run with Playwright in an ephemeral context, never on a student's profile.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const browser=await chromium.launch({executablePath:process.env.CHROME})
try {
const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
const failures=[]
page.on('pageerror',e=>failures.push(e.message))
await page.goto('http://127.0.0.1:5298/?demo=1#/today')
for (const route of 'today study schedule growth post me focus campus campus/club campus/map teacher inbox class mistakes intel lab rings tree wander'.split(' ')){
 await page.evaluate(r=>location.hash='/'+r,route)
 await page.waitForSelector('.page--'+route.split('/')[0])
 await page.waitForTimeout(1250)
 assert.equal(await page.locator('.dock-bay').count(),4)
 const measure=async()=>page.evaluate(()=>({width:document.documentElement.scrollWidth,remaining:document.documentElement.scrollHeight-innerHeight-scrollY,opacity:Number(getComputedStyle(document.querySelector('.rf-feather')).opacity)}))
 for(const gap of [100000,60,0]){
 await page.evaluate(g=>scrollTo(0,Math.max(0,document.documentElement.scrollHeight-innerHeight-g)),gap)
 await page.waitForTimeout(350)
 const result=await measure()
 console.log(route,result)
 assert.ok(result.width<=390)
 assert.ok(Math.abs(result.opacity-Math.min(1,result.remaining/120))<0.08)
 }
}
assert.deepEqual(failures,[])
} finally {await browser.close()}
