/* Pengaman: kalau app.js gagal (contoh iPhone lama), skrin pembuka tetap hilang dan ralat sebenar dipaparkan supaya boleh dilaporkan. */
setTimeout(function(){var s=document.getElementById('splash');if(s&&s.parentNode)s.parentNode.removeChild(s);
var v=document.getElementById('view');if(!v||!v.querySelector('.loading')||!__shErr.length)return;
var p=document.createElement('p');p.className='err';p.textContent=(document.documentElement.lang==='en'?'The app could not start on this phone. Please screenshot this and send it to us: ':'App tidak dapat dibuka di telefon ini. Sila tangkap skrin ini dan hantar kepada kami: ')+__shErr.join(' | ')+' · '+navigator.userAgent;v.appendChild(p)},8000)
