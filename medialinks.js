'use strict';
/* medialinks.js — reconnaissance des liens de vidéos et de musique (YouTube, Vimeo, Spotify…). Partagé par le Tchat, Konekt, Playlist Medias et Pense-Bête. */
/* Liens de vidéos et de musique (YouTube, Dailymotion, Vimeo, Rutube, Youku, Bilibili, Twitch, TikTok, Odysee, Niconico, Spotify, SoundCloud, Deezer, Apple Music, Bandcamp, Mixcloud, Tidal, Audiomack…) :
   chaque lien reconnu devient une carte cliquable qui s'ouvre dans un nouvel onglet. Rien n'est lu ni téléchargé : seul le lien est ouvert (miniature chargée uniquement pour YouTube et Dailymotion).
   Un lien n'est reconnu que s'il pointe vers une page précise (pas la page d'accueil) ; les liens https sont ouverts tels quels, sans identifiants. */
const CHAT_MEDIA = [
  ['YouTube', 'v', /^(?:www\.|m\.|music\.)?(?:youtube\.com|youtube-nocookie\.com|youtu\.be)$/],
  ['Dailymotion', 'v', /^(?:www\.|geo\.)?(?:dailymotion\.com|dai\.ly)$/], ['Vimeo', 'v', /^(?:www\.|player\.)?vimeo\.com$/], ['Rutube', 'v', /^(?:www\.)?rutube\.ru$/],
  ['Youku', 'v', /^(?:[\w-]+\.)?youku\.com$/], ['Bilibili', 'v', /^(?:www\.|m\.)?(?:bilibili\.com|b23\.tv)$/], ['Twitch', 'v', /^(?:www\.|m\.|clips\.)?twitch\.tv$/],
  ['TikTok', 'v', /^(?:www\.|vm\.|m\.)?tiktok\.com$/], ['Odysee', 'v', /^(?:www\.)?odysee\.com$/], ['Niconico', 'v', /^(?:www\.|sp\.)?(?:nicovideo\.jp|nico\.ms)$/], ['Facebook Watch', 'v', /^(?:www\.|m\.)?(?:facebook\.com|fb\.watch)$/],
  ['Instagram', 'v', /^(?:www\.)?instagram\.com$/], ['Kick', 'v', /^(?:www\.)?kick\.com$/], ['VK Vidéo', 'v', /^(?:www\.|m\.)?(?:vk\.com|vkvideo\.ru)$/], ['Arte', 'v', /^(?:www\.)?arte\.tv$/], ['France.tv', 'v', /^(?:www\.)?france\.tv$/],
  ['Spotify', 'm', /^(?:open\.|play\.)?spotify\.com$|^spotify\.link$/], ['SoundCloud', 'm', /^(?:www\.|m\.|on\.)?soundcloud\.com$/], ['Deezer', 'm', /^(?:www\.)?deezer\.com$|^link\.deezer\.com$|^dzr\.page\.link$/],
  ['Apple Music', 'm', /^(?:music|embed\.music)\.apple\.com$/], ['Bandcamp', 'm', /^(?:[\w-]+\.)?bandcamp\.com$/], ['Mixcloud', 'm', /^(?:www\.)?mixcloud\.com$/], ['Tidal', 'm', /^(?:listen\.|www\.)?tidal\.com$/],
  ['Audiomack', 'm', /^(?:www\.)?audiomack\.com$/], ['Qobuz', 'm', /^(?:open\.|play\.|www\.)?qobuz\.com$/], ['Amazon Music', 'm', /^music\.amazon\.[a-z.]{2,6}$/], ['NetEase Music', 'm', /^(?:music\.163\.com|y\.music\.163\.com)$/], ['QQ Music', 'm', /^y\.qq\.com$/]
];
function chatMediaInfo(raw) {
  try {
    const u = new URL(raw); if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
    const h = u.hostname.toLowerCase(), path = u.pathname.replace(/\/+$/, '');
    for (const [name, kind, re] of CHAT_MEDIA) {
      if (!re.test(h)) continue;
      if (name === 'YouTube') {
        const p = u.pathname.split('/'); let id = '';
        if (/youtu\.be$/.test(h)) id = p[1] || ''; else id = p[1] === 'watch' ? (u.searchParams.get('v') || '') : ['shorts', 'embed', 'live', 'v'].includes(p[1]) ? (p[2] || '') : '';
        if (!/^[\w-]{11}$/.test(id)) return null;
        const t = u.searchParams.get('t') || u.searchParams.get('start') || '', sec = /^\d{1,6}s?$/.test(t) ? parseInt(t, 10) : 0;
        return { name: h.startsWith('music.') ? 'YouTube Music' : name, kind: h.startsWith('music.') ? 'm' : kind, href: (h.startsWith('music.') ? 'https://music.youtube.com/watch?v=' : 'https://www.youtube.com/watch?v=') + id + (sec ? '&t=' + sec + 's' : ''), thumb: 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg', key: 'y' + id };
      }
      if (path.length < 2) return null;   // page d'accueil : simple lien
      let thumb = '';
      if (name === 'Dailymotion') { const m = /\/video\/([a-z0-9]{5,12})/i.exec(u.pathname) || (/dai\.ly$/.test(h) ? /^\/([a-z0-9]{5,12})$/i.exec(u.pathname) : null); if (m) thumb = 'https://www.dailymotion.com/thumbnail/video/' + m[1]; else return null; }
      return { name, kind, href: 'https://' + u.host + u.pathname + u.search, thumb, key: h + path };
    }
  } catch { /* adresse illisible */ }
  return null;
}
