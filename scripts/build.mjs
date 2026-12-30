import {execFileSync} from 'node:child_process';
import {readFile, readdir, mkdir, writeFile, copyFile} from 'node:fs/promises';
import {extname} from 'node:path';
const formats={
  '.html':'text/html; charset=utf-8',
  '.css':'text/css; charset=utf-8',
  '.js':'text/javascript; charset=utf-8',
  '.txt':'text/plain; charset=utf-8',
  '.woff':'font/woff',
  '.webp':'image/webp',
  '.svg':'image/svg+xml',
  '.webmanifest':'application/manifest+json',
  '.mp4':'video/mp4',
  '.png':'image/png',
};
const files={};
async function collect(dir){
  for(const ent of await readdir('client'+dir,{withFileTypes:true})){
    const url=dir+'/'+ent.name;
    if(ent.isDirectory()){await collect(url);continue}
    const ext=extname(url);
    if(!formats[ext]||!ent.isFile())throw Error('Unexpected asset '+url);
    const binary=['.webp','.woff','.png','.mp4'].includes(ext);
    files[url]={type:formats[ext],binary,body:await readFile('client'+url,binary?'base64':'utf8')};
  }
}
await collect('');
// Build a small offline edition from the two public files only. Exclude paths
// and OS metadata so the download is portable across desktop systems.
files['/PlayMatrix-Portable.zip']={
  type:'application/zip',binary:true,
  body:execFileSync('zip',['-q','-X','-j','-','PlayMatrix.html','README.txt'],{cwd:'portable'}).toString('base64')
};
// Browser decoders are served from our own origin and loaded only when needed.
for(const [name,location] of [
  ['hls','hls.js/dist/hls.min.mjs'],
  ['mediabunny','mediabunny/dist/bundles/mediabunny.min.mjs']
]){
  files['/vendor/'+name+'.js']={type:formats['.js'],binary:false,body:await readFile('node_modules/'+location,'utf8')};
  files['/vendor/'+name+'-LICENSE.txt']={type:formats['.txt'],binary:false,body:await readFile('node_modules/'+location.split('/')[0]+'/LICENSE','utf8')};
}
files['/vendor/sources.txt']={type:formats['.txt'],binary:false,body:
  'Unmodified browser distributions and corresponding sources\nhls.js 1.7.5 https://github.com/video-dev/hls.js/tree/v1.7.5\nMediabunny 1.66.8 https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.8.tgz\n'};

if(!files['/index.html'].body.includes('__PLAYNEST_ACCOUNT__'))throw new Error('Missing identity placeholder');
const main=(await Promise.all(['server/index.mjs','server/library.mjs','server/owner.mjs','client/discover.js','server/search.mjs'].map(path=>readFile(path,'utf8')))).join('\n');
await mkdir('dist/server',{recursive:true});
await mkdir('dist/.openai',{recursive:true});
await copyFile('.openai/hosting.json','dist/.openai/hosting.json');
await writeFile('dist/server/index.js','const assets = '+JSON.stringify(files)+';\n'+main);
console.log('Bundled '+Object.keys(files).length+' application assets into the Worker.');
