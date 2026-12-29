# Third-party notices

sergPlayer includes the following open-source components:

| Component | License | Project |
|---|---|---|
| Preact | MIT | https://preactjs.com |
| @preact/signals | MIT | https://github.com/preactjs/signals |
| hls.js | Apache-2.0 | https://github.com/video-dev/hls.js |
| Lucide icons | ISC | https://lucide.dev |
| DOMPurify | MPL-2.0 OR Apache-2.0 | https://github.com/cure53/DOMPurify |
| fflate | MIT | https://github.com/101arrowz/fflate |
| qrcode-generator | MIT | https://github.com/kazuhikoarase/qrcode-generator |

## Local torrent engine (user-installed `sp.torrent.local` module)

The `sp.torrent.local` module (plugin + bundled engine) is MIT. It is **not** part
of the store ipk: the engine bundle ships inside the module archive and runs in
the app's phone service through its generic Node host. The bundle embeds the
following open-source components:

| Component | License | Project |
|---|---|---|
| webtorrent | MIT | https://github.com/webtorrent/webtorrent |
| bittorrent-dht | MIT | https://github.com/webtorrent/bittorrent-dht |
| bittorrent-protocol | MIT | https://github.com/webtorrent/bittorrent-protocol |
| bittorrent-tracker | MIT | https://github.com/webtorrent/bittorrent-tracker |
| create-torrent | MIT | https://github.com/webtorrent/create-torrent |
| parse-torrent | MIT | https://github.com/webtorrent/parse-torrent |
| simple-peer | MIT | https://github.com/feross/simple-peer |
| torrent-discovery | MIT | https://github.com/webtorrent/torrent-discovery |
| mime | MIT | https://github.com/broofa/mime |
| debug | MIT | https://github.com/debug-js/debug |
| simple-sha1 | MIT | https://github.com/feross/simple-sha1 |
| range-parser | MIT | https://github.com/jshttp/range-parser |
| ws | MIT | https://github.com/websockets/ws |

The engine runs on pure-JS `webtorrent` (TCP + DHT); no native addons are used.
Optional native modules (`utp-native`, `bufferutil`, `utf-8-validate`) are not
bundled and are skipped at runtime. The `webtorrent` / `bittorrent-tracker`
packages also live in the app's devDependencies to seed the integration test
(`npm run test:torrent`). Remaining transitive dependencies are
MIT/ISC/BSD-licensed; see each package's license file in `app/node_modules`.

## Demo media

`MyTVApp/demo/sample.mp4` and the HLS segments in `MyTVApp/demo/hls/` are excerpts from
**Big Buck Bunny** © 2008 Blender Foundation / www.bigbuckbunny.org, licensed under
Creative Commons Attribution 3.0 (CC-BY 3.0):
https://creativecommons.org/licenses/by/3.0/

The HLS packaging used for the demo follows the public Mux test stream
(`https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8`). The files are bundled only as
offline test content and are not part of the application UI.

External demo stream URLs in `app/src/demo/demo.m3u` (Sintel, Tears of Steel, Apple BipBop,
Mux/Akamai live tests) are public test streams owned by their respective authors; they are
referenced, not redistributed.

Application icons (`app-icon-film.png`, `app-icon-film-large.png`, `app-icon-film-xl.png`) are the owner's
sergPlayer assets.

## EPG

The default EPG addresses (`http://epg.one/epg2.xml` and `http://epg.one/edem.xml.gz`) are public
XMLTV guides operated by epg.one. They are fetched at runtime and not bundled with the
application. The list can be changed or cleared in Settings → EPG addresses.

## Skip-segment databases

Intro, recap, preview, and credits timestamps are fetched on demand from open community APIs
and are not bundled with the application:

- **SkipDB** (`https://skipdb.tv`) — licensed under the **Open Database License (ODbL 1.0)**.
- **TheIntroDB** (`https://theintrodb.org`) — open intro/credits timestamp API.
- **IntroDB** (`https://introdb.app`) — open TV intro/outro timestamp API.
- **AniSkip** (`https://aniskip.com`) — open anime opening/ending/recap timestamp API (resolved via **ARM** `https://arm.haglund.dev` and **Jikan** `https://jikan.moe`).
