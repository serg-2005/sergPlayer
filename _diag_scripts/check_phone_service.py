import json
import time

import paramiko
import urllib.request

c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect('192.168.1.98', username='root', password='alpine', timeout=15,
          allow_agent=False, look_for_keys=False)


def sh(cmd, timeout=30):
    _, o, e = c.exec_command(cmd, timeout=timeout)
    return o.read().decode('utf-8', 'replace'), e.read().decode('utf-8', 'replace')


out, err = sh("luna-send -n 1 luna://com.serg4.player.phone/start '{\"\":\"\"}'")
print('start:', out.strip()[:200], err.strip()[:100])
try:
    data = json.loads(out)
    token = data.get('token', '')
    port = data.get('port', '')
    print('token?', bool(token), 'port:', port)
except Exception as ex:
    print('parse err:', ex, out[:120])
    token, port = '', ''

if token:
    # The phone server URL format used by the app: http://<tv-ip>:<port>/phone?token=...
    for path in ['/phone', '/account']:
        try:
            url = f'http://192.168.1.98:{port or 8088}{path}?token={token}'
            body = urllib.request.urlopen(url, timeout=8).read().decode('utf-8', 'replace')
            print(path, '->', len(body), 'bytes; has webdav?', 'webdav' in body.lower(),
                  '; has avatar?', 'avatar' in body.lower())
        except Exception as ex:
            print(path, 'ERR', ex)

# check for a recovery-block remnant in account.html (must be gone)
out, _ = sh('grep -c "recovery" /media/developer/apps/usr/palm/services/com.serg4.player.phone/account.html || true')
print('account.html recovery mentions:', out.strip())
out, _ = sh('grep -c "webdav" /media/developer/apps/usr/palm/services/com.serg4.player.phone/phone-service.js || true')
print('phone-service.js webdav mentions:', out.strip())
c.close()
