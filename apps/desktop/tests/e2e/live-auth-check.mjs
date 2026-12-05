import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import{_electron as electron}from'playwright'
const ud=fs.mkdtempSync(path.join(os.tmpdir(),'rp-live-'))
const app=await electron.launch({args:['.'],cwd:process.cwd(),env:{...process.env,NODE_ENV:'production',RIFTPILOT_E2E:'1',RIFTPILOT_USER_DATA_DIR:ud},timeout:30000})
const page=await app.firstWindow();await page.waitForTimeout(7000)
console.log('URL',page.url());console.log('BODY',(await page.locator('body').innerText()).slice(0,600).replaceAll('\n',' | '));await page.screenshot({path:'/tmp/riftpilot-live-auth.png',fullPage:true});await app.close();fs.rmSync(ud,{recursive:true,force:true})
