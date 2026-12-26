/** Registra interações reais do HTML no Chrome. O cursor colorido só aparece na gravação. */
import {chromium} from '../web/node_modules/playwright/index.mjs'
import {mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
const dir=fileURLToPath(new URL('build/video/',import.meta.url))
mkdirSync(dir,{recursive:true})
const base=new URL('Bellamore.html',import.meta.url).href
const size={width:1440,height:900}
const b=await chromium.launch({channel:'chrome'})
const p=await b.newPage({viewport:size,recordVideo:{dir,size},locale:'pt-BR',timezoneId:'America/Sao_Paulo'})
p.setDefaultTimeout(5000)
p.on('pageerror',e=>console.error(e))
const pausa=ms=>p.waitForTimeout(ms)
const botao=name=>p.getByRole('button',{name,exact:true}).first()
const pos=async(loc,dx=0,dy=0)=>{
  const area=await loc.boundingBox()
  if(!area)throw Error('Controle indisponível: '+loc)
  await p.mouse.move(area.x+area.width/2+dx,area.y+area.height/2+dy,{steps:23})
}
async function clicar(loc){
  await pos(loc)
  await pausa(180)
  await p.mouse.down()
  await pausa(90)
  await p.mouse.up()
  await pausa(700)
}
try{
  await p.goto(base)
  await p.waitForSelector('.seguinte')
  await p.evaluate(()=>{
    const mouse=document.createElement('span')
    Object.assign(mouse.style,{position:'fixed',pointerEvents:'none',left:'-8px',top:'-8px',background:'#553593',border:'2px solid white',
      width:'17px',height:'17px',opacity:'0',boxShadow:'0 2px 5px #21103133',borderRadius:'50%',zIndex:9000})
    document.body.append(mouse)
    window.addEventListener('pointermove',event=>{
      const pai=document.querySelector('dialog[open]')||document.body
      if(mouse.parentElement!==pai)pai.append(mouse)
      mouse.style.opacity='.95'
      mouse.style.translate=event.clientX+'px '+event.clientY+'px'
    },true)
    window.addEventListener('pointerdown',()=>mouse.animate([{scale:'1'},{scale:'1.5'},{scale:'.85'},{scale:'1'}],{duration:300}),true)
  })
  await pausa(1050)
  const graf=p.getByRole('slider')
  await pos(graf,-122,10)
  await pausa(550)
  await pos(graf,12,12)
  await pausa(540)
  await clicar(p.locator('.seguinte'))
  await pausa(1000)
  await clicar(botao('Abrir comanda'))
  await pausa(800)
  await clicar(botao('PIX'))
  await pausa(520)
  await clicar(p.getByRole('button',{name:/Fechar comanda/}).last())
  await p.locator('.bm-sucesso').first().waitFor()
  await pausa(1200)
  await clicar(p.locator('.bm-rail-item[href="#/agenda"]'))
  await pausa(680)
  await clicar(p.locator('.bm-rail-item[href="#/vendas"]'))
  await clicar(p.locator('button:has(.embalagem)').filter({hasText:'Gel de limpeza'}))
  await clicar(p.locator('button:has(.embalagem)').filter({hasText:'Balm labial'}))
  await clicar(botao('PIX'))
  await pausa(400)
  await clicar(p.getByRole('button',{name:/Finalizar venda/}).last())
  await p.getByText('Venda finalizada').waitFor()
  await pausa(1600)
  await p.close()
  const arquivo=await p.video().path()
  const saida=fileURLToPath(new URL('previas/Interacoes.mp4',import.meta.url))
  execFileSync('ffmpeg',['-loglevel','error','-y','-ss','0.6','-i',arquivo,'-c:v','libx264','-crf','16','-preset','fast','-pix_fmt','yuv420p','-movflags','+faststart',saida])
  console.log(saida)
}finally{await b.close()}
