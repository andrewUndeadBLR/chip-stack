const fs=require('node:fs'),path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
const source=read('template.html').replace('<!-- INLINE_STYLE -->',()=>'<style>\n'+read('styles.css')+'\n</style>').replace('<!-- INLINE_SCRIPTS -->',()=>'<script>\n'+read('calculator.js')+'\n</script>\n<script>\n'+read('chip-model.js')+'\n'+read('scanner.js')+'\n'+read('app.js')+'\n</script>');
if(process.argv.includes('--check')){
 if(read('index.html')!==source){console.error('index.html is stale; run node build.cjs');process.exitCode=1;}
}else fs.writeFileSync(path.join(__dirname,'index.html'),source);
