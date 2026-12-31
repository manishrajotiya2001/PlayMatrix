const {parse,embed,direct,batch} = require('../client/media.js');
const assert = require('node:assert/strict');
const yt='fyOVKyaKJq4', ig='C3XrIkehuO2';
const valid = [
 ['youtu.be/'+yt,'YouTube',yt,0],
 ['https://www.youtube.com/watch?v='+yt+'&list=abc&t=1h2m3s','YouTube',yt,3723],
 ['https://youtube.com/shorts/'+yt+'?si=abc','YouTube',yt,0],
 ['https://www.youtube.com/live/'+yt+'#t=73','YouTube',yt,73],
 ['https://www.youtube-nocookie.com/embed/'+yt+'?start=2m20s','YouTube',yt,140],
 ['https://m.youtube.com/watch?v='+yt,'YouTube',yt,0],
 ['https://music.youtube.com/watch?v='+yt+'&autoplay=1&loop=1','YouTube',yt,0],
 ['https://youtu.be/'+yt+'?si=123&t=45','YouTube',yt,45],
 ['http://youtube.com/watch?list=7&v='+yt,'YouTube',yt,0],
];
for(const [input,platform,id,t] of valid){
 const item=parse(input);
 assert.equal(item.platform,platform);
 assert.equal(item.id,id);
 assert.equal(item.start,t);
 assert.match(embed(item),/^https:\/\/www\.youtube\.com\/embed\/[\w-]{11}\?playsinline=1(?:&start=\d+)?$/);
 assert.equal(parse(item.url).key,item.key);
 assert(!/autoplay|loop|igsh|list=/.test(embed(item)));
 assert(!/autoplay|loop|igsh|list=/.test(item.url));
}
const invalid=['', 'ftp://youtube.com/watch?v='+yt,'https://youtu.be/abc','https://youtube.com/watch?v=','youtube.com','https://www.youtube.com/playlist?list=123','https://www.youtube.com/@something','https://instagram.com/someprofile','https://instagram.com/stories/creator/9876768123','javascript:alert(1)','https://notyoutube.com/watch?v='+yt,'https://www.youtube.com.evil.test/watch?v='+yt,'https://www.youtube.com@other.example/watch?v='+yt,'https://username@www.instagram.com/reel/'+ig,'https://instagram.com/reel/'+ig+'/<b>','https://www.youtube.com/watch?v=<img%20src=x>','https://youtu.be/'+yt+'/extra','https://instagram.com/reel/','https://instagram.com/reel/../','https://www.instagram.com/share/reel/'+ig+'/?igsh=123'];
for(const input of invalid)assert.equal(parse(input),null,input);
console.log(valid.length+' valid URLs and '+invalid.length+' invalid URLs passed.');
for(const input of [
  'https://www.instagram.com/reel/'+ig+'/?igsh=ABC','instagram.com/user/reel/'+ig,
  'https://www.instagram.com/reels/'+ig,'https://www.instagram.com/p/'+ig+'/',
  'https://m.instagram.com/tv/'+ig,'https://instagram.com/reel/'+ig+'/embed/',
  'https://instagr.am/p/'+ig+'/', 'https://instagram.com./clip.mp4',
  'https://www.instagram.com/example.m3u8','https://www.instagr.am/share/clip?type=video/mp4'
]){
  assert.equal(parse(input),null);
  assert.equal(direct(input,true),null);
  assert.equal(batch(input,true).items.length,0);
}
assert.equal(embed({platform:'Instagram',url:'https://www.instagram.com/reel/'+ig+'/',id:ig}),null);
